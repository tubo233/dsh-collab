import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { computeDownstreamBlockedIds, computeReadyNodeIds } from '../core/dag.js';
import { rankCandidatesForTask, type ScoredCandidate } from '../core/routing.js';
import { computePlanFreezeHash, validatePlanSpec } from '../core/schema.js';
import {
  lockNodeForAttempt,
  swapUnstartedAssignment,
  TERMINAL_NODE_STATUSES,
  transitionNodeStatus,
} from '../core/state-machine.js';
import type {
  AttemptRecord,
  LeaderboardEntry,
  LocalBattleRecord,
  ModelCatalogEntry,
  NodeRuntimeState,
  PlanSpec,
  RunState,
  TaskType,
  WorkerRoute,
} from '../core/types.js';
import type { WorkerDriver } from '../drivers/types.js';
import { FakeWorkerDriver } from '../drivers/fake.js';
import { RunEventStore, type TranscriptItem } from './event-store.js';
import { PhysicalRepoLockManager, resolvePhysicalRepoIdentity } from './repo-lock.js';

export type StreamListener = (event: {
  channel: 'run' | 'transcript';
  runId: string;
  seq?: number;
  attemptId?: string;
  offset?: number;
  data: unknown;
}) => void;

export interface NoticeCallback {
  (notice: {
    noticeId: string;
    runId: string;
    captainSessionId: string;
    text: string;
  }): Promise<void> | void;
}

export class CollabService {
  readonly stateDirName: string;
  readonly lockManager: PhysicalRepoLockManager;
  private runs = new Map<string, { state: RunState; store: RunEventStore; repoKeyHash: string; ownerId: string; lockEpoch: number }>();
  private drivers = new Map<string, WorkerDriver>();
  private catalog: ModelCatalogEntry[] = [];
  private leaderboards: LeaderboardEntry[] = [];
  private battleRecords: LocalBattleRecord[] = [];
  private aliases: Record<string, string> = {};
  private listeners = new Set<StreamListener>();
  private noticeCallback?: NoticeCallback;
  private activeAbortControllers = new Map<string, AbortController>();
  private approvingRuns = new Set<string>();
  private disposed = false;

  constructor(opts: { stateDirName?: string; locksRoot?: string } = {}) {
    this.stateDirName = opts.stateDirName ?? '.collab';
    this.lockManager = new PhysicalRepoLockManager(opts.locksRoot);
    this.registerDriver(new FakeWorkerDriver());
  }

  registerDriver(driver: WorkerDriver): void {
    this.drivers.set(driver.id, driver);
  }

  getDriver(id: string): WorkerDriver | undefined {
    return this.drivers.get(id);
  }

  setCatalog(catalog: ModelCatalogEntry[]): void {
    this.catalog = catalog;
  }

  getCatalog(): ModelCatalogEntry[] {
    return this.catalog;
  }

  setLeaderboards(entries: LeaderboardEntry[], aliases: Record<string, string> = {}): void {
    this.leaderboards = entries;
    this.aliases = aliases;
  }

  setBattleRecords(records: LocalBattleRecord[]): void {
    this.battleRecords = records;
  }

  onNotice(cb: NoticeCallback): () => void {
    this.noticeCallback = cb;
    return () => {
      if (this.noticeCallback === cb) this.noticeCallback = undefined;
    };
  }

  subscribeStream(listener: StreamListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitStream(ev: Parameters<StreamListener>[0]): void {
    for (const l of this.listeners) {
      try {
        l(ev);
      } catch {
        // ignore broken SSE consumer
      }
    }
  }

  getCandidates(taskType: TaskType): ScoredCandidate[] {
    return rankCandidatesForTask(taskType, this.catalog, this.leaderboards, this.battleRecords, this.aliases);
  }

  listRuns(): RunState[] {
    return [...this.runs.values()].map((r) => r.state);
  }

  getRun(runId: string): RunState | undefined {
    return this.runs.get(runId)?.state;
  }

  async getTranscript(runId: string, attemptId: string, sinceOffset = 0): Promise<TranscriptItem[]> {
    const entry = this.runs.get(runId);
    if (!entry) return [];
    return entry.store.readTranscript(attemptId, sinceOffset);
  }

  async proposePlan(input: {
    workspacePath: string;
    captainSessionId: string;
    plan: PlanSpec;
    runId?: string;
  }): Promise<{ run: RunState; softWarnings: string[] }> {
    const validation = validatePlanSpec(input.plan, this.catalog);
    if (!validation.valid) {
      throw new Error(
        `PLAN_VALIDATION_FAILED: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`,
      );
    }

    const repo = await resolvePhysicalRepoIdentity(input.workspacePath);
    const runId = input.runId ?? `run-${randomUUID().slice(0, 8)}`;
    const runDir = join(input.workspacePath, this.stateDirName, 'runs', runId);
    const store = new RunEventStore(runDir);
    const ownerId = `collab-${process.pid}-${randomUUID().slice(0, 6)}`;
    const lock = await this.lockManager.acquire({
      repoKeyHash: repo.repoKeyHash,
      repoCommonDir: repo.repoCommonDir,
      ownerId,
      runId,
    });

    const nodes: Record<string, NodeRuntimeState> = {};
    for (const n of input.plan.nodes) {
      nodes[n.id] = {
        nodeId: n.id,
        version: 1,
        status: 'planned',
        assignment: n.assignment,
        fallbacks: n.fallbacks,
        swappedFromInitial: false,
        attemptIds: [],
        attemptsUsed: 0,
        hostFeedbackRetriesUsed: 0,
        reviewRoundsUsed: 0,
        askHostCount: 0,
      };
    }

    const now = new Date().toISOString();
    const initialState: RunState = {
      schemaVersion: 1,
      runId,
      repoCommonDir: repo.repoCommonDir,
      workspacePath: input.workspacePath,
      captainSessionId: input.captainSessionId,
      integrationBranch: `collab/${runId}`,
      status: 'awaiting_approval',
      revision: 1,
      approvedByUser: false,
      paused: false,
      plan: input.plan,
      nodes,
      attempts: {},
      lastSeq: 0,
      epoch: lock.epoch,
      createdAt: now,
      updatedAt: now,
      totalEstimatedSpendUsd: 0,
      softConstraintWarnings: validation.softWarnings,
    };

    const ev = await store.append('run.created', { initialState }, { epoch: lock.epoch, runId });
    const state = store.getState()!;
    this.runs.set(runId, { state, store, repoKeyHash: repo.repoKeyHash, ownerId, lockEpoch: lock.epoch });
    this.emitStream({ channel: 'run', runId, seq: ev.seq, data: { type: ev.type, state } });
    return { run: state, softWarnings: validation.softWarnings };
  }

  async revisePlan(input: {
    runId: string;
    expectedRevision: number;
    plan: PlanSpec;
  }): Promise<{ run: RunState; softWarnings: string[] }> {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    if (rec.state.revision !== input.expectedRevision) {
      throw new Error(`VERSION_CONFLICT: 方案版本已变（当前 ${rec.state.revision}）`);
    }
    if (rec.state.approvedByUser) {
      throw new Error('PLAN_ALREADY_APPROVED: 已批准的方案不可通过 revisePlan 直接覆盖');
    }
    const validation = validatePlanSpec(input.plan, this.catalog, rec.state.plan);
    if (!validation.valid) {
      throw new Error(
        `PLAN_VALIDATION_FAILED: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`,
      );
    }
    const ev = await rec.store.append('run.plan_revised', { plan: input.plan }, { epoch: rec.lockEpoch, runId: input.runId });
    rec.state = rec.store.getState()!;
    this.emitStream({ channel: 'run', runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
    return { run: rec.state, softWarnings: validation.softWarnings };
  }

  async swapNodeAssignment(input: {
    runId: string;
    nodeId: string;
    expectedVersion: number;
    nextRoute: WorkerRoute;
    reason?: string;
  }): Promise<RunState> {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    const current = rec.state.nodes[input.nodeId];
    if (!current) throw new Error(`NODE_NOT_FOUND: ${input.nodeId}`);
    const nextNode = swapUnstartedAssignment(current, input.expectedVersion, input.nextRoute, input.reason);
    const ev = await rec.store.append(
      'node.assignment_swapped',
      { nodeId: input.nodeId, nodeState: nextNode },
      { epoch: rec.lockEpoch, runId: input.runId },
    );
    rec.state = rec.store.getState()!;
    this.emitStream({ channel: 'run', runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
    return rec.state;
  }

  /** Approve plan with mandatory hash & revision binding (triggered ONLY by user UI/explicit action). */
  async approveAndRun(input: {
    runId: string;
    planHash: string;
    expectedRevision: number;
    captainSessionId?: string;
  }): Promise<RunState> {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    if (rec.state.approvedByUser || this.approvingRuns.has(input.runId)) {
      // Idempotent duplicate click guard (sync + async)
      return rec.state;
    }
    if (input.captainSessionId && rec.state.captainSessionId !== input.captainSessionId) {
      throw new Error('UNAUTHORIZED_APPROVAL: 会话身份不匹配，拒绝批准');
    }
    if (rec.state.revision !== input.expectedRevision) {
      throw new Error(`REVISION_MISMATCH: expected ${input.expectedRevision}, actual ${rec.state.revision}`);
    }
    const computedHash = computePlanFreezeHash(rec.state.plan);
    if (computedHash !== input.planHash) {
      throw new Error(`PLAN_HASH_MISMATCH: 方案内容已变化，请刷新后再批准`);
    }

    this.approvingRuns.add(input.runId);
    try {
      const ev = await rec.store.append('run.approved', { planHash: computedHash }, { epoch: rec.lockEpoch, runId: input.runId });
      rec.state = rec.store.getState()!;
      this.emitStream({ channel: 'run', runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });

      void this.driveRun(input.runId);
      return rec.state;
    } finally {
      this.approvingRuns.delete(input.runId);
    }
  }

  private async driveRun(runId: string): Promise<void> {
    const rec = this.runs.get(runId);
    if (!rec || this.disposed) return;

    while (!this.disposed) {
      const state = rec.state;
      if (!state.approvedByUser || state.paused || state.status !== 'running') break;

      const readyIds = computeReadyNodeIds(state.plan.nodes, state.nodes);
      for (const nodeId of readyIds) {
        const nodeState = transitionNodeStatus(rec.state.nodes[nodeId]!, 'ready');
        const ev = await rec.store.append(
          'node.status_changed',
          { nodeId, nodeState },
          { epoch: rec.lockEpoch, runId },
        );
        rec.state = rec.store.getState()!;
        this.emitStream({ channel: 'run', runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
      }

      const toRun = Object.values(rec.state.nodes).filter((n) => n.status === 'ready');
      if (toRun.length === 0) {
        const allTerminal = Object.values(rec.state.nodes).every((n) => TERMINAL_NODE_STATUSES.has(n.status));
        if (allTerminal) {
          const allOk = Object.values(rec.state.nodes).every((n) => n.status === 'succeeded' || n.status === 'skipped');
          const nextStatus = allOk ? 'awaiting_acceptance' : 'needs_attention';
          const ev = await rec.store.append(
            'run.status_changed',
            { status: nextStatus },
            { epoch: rec.lockEpoch, runId },
          );
          rec.state = rec.store.getState()!;
          this.emitStream({ channel: 'run', runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
          await this.emitWakeupNotice(
            rec.state,
            allOk
              ? `协作运行 ${runId} 所有步骤已完成，请检查结果并向用户汇报总验收。`
              : `协作运行 ${runId} 部分步骤失败并进入待处理状态，请查看并决定下一步处理。`,
          );
          await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch);
        }
        break;
      }

      await Promise.all(toRun.map((n) => this.executeNode(runId, n.nodeId)));
    }
  }

  private async executeNode(runId: string, nodeId: string): Promise<void> {
    const rec = this.runs.get(runId);
    if (!rec) return;
    const planNode = rec.state.plan.nodes.find((n) => n.id === nodeId);
    const nodeRt = rec.state.nodes[nodeId];
    if (!planNode || !nodeRt || nodeRt.status !== 'ready') return;

    const attemptId = `att-${randomUUID().slice(0, 8)}`;
    const locked = lockNodeForAttempt(nodeRt, nodeRt.version, attemptId);
    const lockEv = await rec.store.append(
      'node.locked_for_attempt',
      { nodeId, nodeState: locked },
      { epoch: rec.lockEpoch, runId, attemptId },
    );
    rec.state = rec.store.getState()!;
    this.emitStream({ channel: 'run', runId, seq: lockEv.seq, data: { type: lockEv.type, state: rec.state } });

    const attempt: AttemptRecord = {
      id: attemptId,
      nodeId,
      attemptNumber: locked.attemptsUsed,
      route: locked.assignment,
      status: 'running',
      isFallback: false,
      startedAt: new Date().toISOString(),
    };
    const startEv = await rec.store.append('attempt.started', { attempt }, { epoch: rec.lockEpoch, runId, attemptId });
    rec.state = rec.store.getState()!;
    this.emitStream({ channel: 'run', runId, seq: startEv.seq, data: { type: startEv.type, state: rec.state } });

    const driver = this.getDriver(locked.assignment.agent);
    if (!driver) {
      const ended: AttemptRecord = {
        ...attempt,
        status: 'ended',
        outcome: 'errored',
        errorKind: 'unknown',
        errorMessage: `Driver "${locked.assignment.agent}" is not registered`,
        endedAt: new Date().toISOString(),
      };
      await rec.store.append('attempt.ended', { attempt: ended }, { epoch: rec.lockEpoch, runId, attemptId });
      const failedNode = transitionNodeStatus({ ...rec.state.nodes[nodeId]!, activeAttemptId: undefined }, 'failed');
      await rec.store.append('node.status_changed', { nodeId, nodeState: failedNode }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState()!;
      return;
    }

    const abortController = new AbortController();
    this.activeAbortControllers.set(attemptId, abortController);
    let failed = false;
    let errorMsg = '';

    try {
      const session = await driver.start(
        {
          attemptId,
          runId,
          nodeId,
          route: locked.assignment,
          cwd: rec.state.workspacePath,
          permission: planNode.permission,
          briefPath: join(rec.state.workspacePath, this.stateDirName, 'runs', runId, `${nodeId}.brief.md`),
          promptText: planNode.brief,
          captainSessionId: rec.state.captainSessionId,
        },
        abortController.signal,
      );

      for await (const ev of session.events) {
        if (ev.kind === 'error') {
          failed = true;
          errorMsg = ev.message;
        }
        const text =
          ev.kind === 'message_delta' || ev.kind === 'thinking_delta'
            ? ev.text
            : ev.kind === 'tool_call'
              ? `${ev.toolName} ${ev.argsSummary ?? ''}`.trim()
              : ev.kind === 'tool_result'
                ? `${ev.toolName}: ${ev.ok ? 'ok' : 'fail'} ${ev.summary ?? ''}`.trim()
                : ev.kind === 'file_change'
                  ? `${ev.op} ${ev.path}`
                  : ev.kind === 'error'
                    ? ev.message
                    : ev.kind === 'turn_end'
                      ? ev.summary ?? `exit ${ev.exitCode}`
                      : `tokens=${ev.inputTokens}/${ev.outputTokens}`;
        const item = await rec.store.appendTranscript(attemptId, {
          timestamp: new Date().toISOString(),
          kind: ev.kind === 'usage' || ev.kind === 'turn_end' ? 'status' : ev.kind,
          text,
        });
        this.emitStream({
          channel: 'transcript',
          runId,
          attemptId,
          offset: item.offset,
          data: item,
        });
      }
    } catch (err) {
      failed = true;
      errorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      this.activeAbortControllers.delete(attemptId);
    }

    const endedAttempt: AttemptRecord = {
      ...attempt,
      status: 'ended',
      outcome: failed ? 'errored' : 'delivered',
      ...(failed ? { errorKind: 'task_failure', errorMessage: errorMsg } : {}),
      endedAt: new Date().toISOString(),
    };
    await rec.store.append('attempt.ended', { attempt: endedAttempt }, { epoch: rec.lockEpoch, runId, attemptId });
    rec.state = rec.store.getState()!;

    if (failed) {
      const failedState = transitionNodeStatus({ ...rec.state.nodes[nodeId]!, activeAttemptId: undefined }, 'failed');
      const nodeEv = await rec.store.append(
        'node.status_changed',
        { nodeId, nodeState: failedState },
        { epoch: rec.lockEpoch, runId },
      );
      rec.state = rec.store.getState()!;
      this.emitStream({ channel: 'run', runId, seq: nodeEv.seq, data: { type: nodeEv.type, state: rec.state } });

      const blockedIds = computeDownstreamBlockedIds(nodeId, rec.state.plan.nodes, rec.state.nodes);
      for (const bId of blockedIds) {
        const bNode = transitionNodeStatus({ ...rec.state.nodes[bId]!, blockedBy: [nodeId] }, 'blocked');
        await rec.store.append('node.status_changed', { nodeId: bId, nodeState: bNode }, { epoch: rec.lockEpoch, runId });
      }
      rec.state = rec.store.getState()!;
    } else {
      const verifyingState = transitionNodeStatus({ ...rec.state.nodes[nodeId]!, activeAttemptId: undefined }, 'verifying');
      await rec.store.append('node.status_changed', { nodeId, nodeState: verifyingState }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState()!;

      const mergingState = transitionNodeStatus(rec.state.nodes[nodeId]!, 'merging');
      await rec.store.append('node.status_changed', { nodeId, nodeState: mergingState }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState()!;

      const succeededState = transitionNodeStatus(rec.state.nodes[nodeId]!, 'succeeded');
      const nodeEv = await rec.store.append(
        'node.status_changed',
        { nodeId, nodeState: succeededState },
        { epoch: rec.lockEpoch, runId },
      );
      rec.state = rec.store.getState()!;
      this.emitStream({ channel: 'run', runId, seq: nodeEv.seq, data: { type: nodeEv.type, state: rec.state } });
    }
  }

  private async emitWakeupNotice(state: RunState, text: string): Promise<void> {
    if (!this.noticeCallback) return;
    await this.noticeCallback({
      noticeId: `${state.runId}:${state.lastSeq}`,
      runId: state.runId,
      captainSessionId: state.captainSessionId,
      text,
    });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    for (const ctrl of this.activeAbortControllers.values()) {
      ctrl.abort();
    }
    this.activeAbortControllers.clear();
    for (const rec of this.runs.values()) {
      await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch).catch(() => {});
    }
  }
}
