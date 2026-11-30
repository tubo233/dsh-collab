import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { computeReadyNodeIds } from '../core/dag.js';
import { rankCandidatesForTask, type ScoredCandidate } from '../core/routing.js';
import { computePlanFreezeHash, validatePlanSpec } from '../core/schema.js';
import {
  lockNodeForAttempt,
  swapUnstartedAssignment,
  TERMINAL_NODE_STATUSES,
  transitionNodeStatus,
} from '../core/state-machine.js';
import type {
  LeaderboardEntry,
  LocalBattleRecord,
  ModelCatalogEntry,
  NodeRuntimeState,
  PlanSpec,
  RunState,
  TaskType,
  WorkerRoute,
} from '../core/types.js';
import type { WorkerDriver, WorkerSession } from '../drivers/types.js';
import { FakeWorkerDriver } from '../drivers/fake.js';
import { type DomainEvent, RunEventStore, type TranscriptItem } from './event-store.js';
import {
  type CrossFamilyReviewRunner,
  executeResilientNode,
  type ManagedRunRecord,
  type OrchestratorContext,
  reconcileRunAfterCrash,
} from './orchestrator.js';
import { PhysicalRepoLockManager, resolvePhysicalRepoIdentity } from './repo-lock.js';
import { isGitRepository } from './worktree.js';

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
  private runs = new Map<string, ManagedRunRecord>();
  private drivers = new Map<string, WorkerDriver>();
  private catalog: ModelCatalogEntry[] = [];
  private leaderboards: LeaderboardEntry[] = [];
  private battleRecords: LocalBattleRecord[] = [];
  private aliases: Record<string, string> = {};
  private listeners = new Set<StreamListener>();
  private noticeCallback?: NoticeCallback;
  private activeSessions = new Map<string, { session: WorkerSession; abort: AbortController }>();
  private activeDriveLoops = new Map<string, Promise<void>>();
  private wakeupTimers = new Set<ReturnType<typeof setTimeout>>();
  private approvingRuns = new Set<string>();
  private disposed = false;
  private secrets: string[] = [];
  private reviewRunner?: CrossFamilyReviewRunner;
  private quotaWaitScale?: number;
  private worktreesRoot?: string;
  private nowFn?: () => number;
  private onAttemptCompleted?: OrchestratorContext['onAttemptCompleted'];

  constructor(opts: {
    stateDirName?: string;
    locksRoot?: string;
    worktreesRoot?: string;
    now?: () => number;
    reviewRunner?: CrossFamilyReviewRunner;
    quotaWaitScale?: number;
    onAttemptCompleted?: OrchestratorContext['onAttemptCompleted'];
  } = {}) {
    this.stateDirName = opts.stateDirName ?? '.collab';
    this.lockManager = new PhysicalRepoLockManager(opts.locksRoot);
    this.worktreesRoot = opts.worktreesRoot;
    this.nowFn = opts.now;
    this.reviewRunner = opts.reviewRunner;
    this.quotaWaitScale = opts.quotaWaitScale;
    this.onAttemptCompleted = opts.onAttemptCompleted;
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
    this.emitStream({
      channel: 'run',
      runId: '__catalog__',
      data: { type: 'catalog.updated', catalog },
    });
  }

  setSecrets(secrets: string[]): void {
    this.secrets = secrets;
    for (const rec of this.runs.values()) rec.store.setSecrets(secrets);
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

  private async appendAndBroadcast(
    rec: ManagedRunRecord,
    type: DomainEvent['type'],
    payload: Record<string, unknown>,
    opts?: { attemptId?: string; operationId?: string },
  ): Promise<DomainEvent> {
    const ev = await rec.store.append(type, payload, {
      epoch: rec.lockEpoch,
      runId: rec.state.runId,
      attemptId: opts?.attemptId,
      operationId: opts?.operationId,
    });
    rec.state = rec.store.getState()!;
    this.emitStream({
      channel: 'run',
      runId: rec.state.runId,
      seq: ev.seq,
      data: { type: ev.type, state: rec.state },
    });
    return ev;
  }

  private async emitDurableNotice(rec: ManagedRunRecord, text: string, existingNoticeId?: string): Promise<void> {
    const noticeId = existingNoticeId ?? `${rec.state.runId}:${rec.state.lastSeq + 1}`;
    if (!existingNoticeId) {
      await this.appendAndBroadcast(rec, 'notice.queued', { noticeId, text });
    }
    if (this.noticeCallback) {
      await this.noticeCallback({
        noticeId,
        runId: rec.state.runId,
        captainSessionId: rec.state.captainSessionId,
        text,
      });
      await this.appendAndBroadcast(rec, 'notice.delivered', { noticeId });
    }
  }

  private createOrchestratorContext(): OrchestratorContext {
    return {
      stateDirName: this.stateDirName,
      worktreesRoot: this.worktreesRoot,
      now: this.nowFn,
      getDriver: (id) => this.getDriver(id),
      getCatalog: () => this.catalog,
      emitStream: (ev) => this.emitStream(ev),
      appendAndBroadcast: (rec, type, payload, opts) => this.appendAndBroadcast(rec, type, payload, opts),
      emitDurableNotice: (rec, text, noticeId) => this.emitDurableNotice(rec, text, noticeId),
      scheduleWakeup: (_runId, delayMs, cb) => {
        const timer = setTimeout(() => {
          this.wakeupTimers.delete(timer);
          if (!this.disposed) void cb();
        }, delayMs);
        timer.unref?.();
        this.wakeupTimers.add(timer);
      },
      registerSession: (attemptId, session, abort) => {
        this.activeSessions.set(attemptId, { session, abort });
      },
      unregisterSession: (attemptId) => {
        this.activeSessions.delete(attemptId);
      },
      isDisposed: () => this.disposed,
      reviewRunner: this.reviewRunner,
      quotaWaitScale: this.quotaWaitScale,
      onAttemptCompleted: this.onAttemptCompleted,
    };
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
    store.setSecrets(this.secrets);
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
      breakers: {},
      pendingSteers: {},
      pendingNotices: {},
      lastSeq: 0,
      epoch: lock.epoch,
      createdAt: now,
      updatedAt: now,
      totalEstimatedSpendUsd: 0,
      softConstraintWarnings: validation.softWarnings,
    };

    const ev = await store.append('run.created', { initialState }, { epoch: lock.epoch, runId });
    const state = store.getState()!;
    const isGitRepo = await isGitRepository(input.workspacePath);
    this.runs.set(runId, { state, store, repoKeyHash: repo.repoKeyHash, ownerId, lockEpoch: lock.epoch, isGitRepo });
    this.emitStream({ channel: 'run', runId, seq: ev.seq, data: { type: ev.type, state } });
    return { run: state, softWarnings: validation.softWarnings };
  }

  /** Recovers a persisted run after host restart / HMR and reconciles all 4 crash windows. */
  async recoverRun(input: { workspacePath: string; runId: string; autoResume?: boolean }): Promise<RunState> {
    const repo = await resolvePhysicalRepoIdentity(input.workspacePath);
    const runDir = join(input.workspacePath, this.stateDirName, 'runs', input.runId);
    const store = new RunEventStore(runDir);
    const { state, events } = await store.loadOrReplay();
    if (!state) throw new Error(`RUN_NOT_FOUND_ON_DISK: ${input.runId}`);

    const ownerId = `collab-${process.pid}-${randomUUID().slice(0, 6)}`;
    const lock = await this.lockManager.acquire({
      repoKeyHash: repo.repoKeyHash,
      repoCommonDir: repo.repoCommonDir,
      ownerId,
      runId: input.runId,
    });
    const isGitRepo = await isGitRepository(input.workspacePath);
    const rec: ManagedRunRecord = {
      state,
      store,
      repoKeyHash: repo.repoKeyHash,
      ownerId,
      lockEpoch: lock.epoch,
      isGitRepo,
    };
    this.runs.set(input.runId, rec);

    const orch = this.createOrchestratorContext();
    await reconcileRunAfterCrash(orch, rec, events);
    if ((input.autoResume ?? true) && rec.state.approvedByUser && !rec.state.paused && rec.state.status === 'running') {
      void this.kickDriveRun(input.runId);
    }
    return rec.state;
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
    await this.appendAndBroadcast(rec, 'run.plan_revised', { plan: input.plan });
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
    await this.appendAndBroadcast(rec, 'node.assignment_swapped', { nodeId: input.nodeId, nodeState: nextNode });
    return rec.state;
  }

  async approveAndRun(input: {
    runId: string;
    planHash: string;
    expectedRevision: number;
    captainSessionId?: string;
  }): Promise<RunState> {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    if (rec.state.approvedByUser || this.approvingRuns.has(input.runId)) {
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
      throw new Error('PLAN_HASH_MISMATCH: 方案内容已变化，请刷新后再批准');
    }

    this.approvingRuns.add(input.runId);
    try {
      await this.appendAndBroadcast(rec, 'run.approved', { planHash: computedHash });
      void this.kickDriveRun(input.runId);
      return rec.state;
    } finally {
      this.approvingRuns.delete(input.runId);
    }
  }

  async steerNode(runId: string, nodeId: string, text: string): Promise<{ liveDelivered: boolean }> {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    const node = rec.state.nodes[nodeId];
    if (!node) throw new Error(`NODE_NOT_FOUND: ${nodeId}`);

    await this.appendAndBroadcast(rec, 'node.steer_queued', { nodeId, text });
    const active = node.activeAttemptId ? this.activeSessions.get(node.activeAttemptId) : undefined;
    if (active?.session.steer) {
      await active.session.steer(text);
      return { liveDelivered: true };
    }
    return { liveDelivered: false };
  }

  async pauseRun(runId: string): Promise<RunState> {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    if (!rec.state.paused) {
      await this.appendAndBroadcast(rec, 'run.paused', {});
    }
    return rec.state;
  }

  async resumeRun(runId: string): Promise<RunState> {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    if (rec.state.paused || rec.state.status === 'needs_attention') {
      await this.appendAndBroadcast(rec, 'run.resumed', {});
      void this.kickDriveRun(runId);
    }
    return rec.state;
  }

  async resolveHumanIntervention(input: {
    runId: string;
    nodeId: string;
    action: 'retry' | 'skip' | 'cancel';
    guidance?: string;
    nextRoute?: WorkerRoute;
  }): Promise<RunState> {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    const node = rec.state.nodes[input.nodeId];
    if (!node) throw new Error(`NODE_NOT_FOUND: ${input.nodeId}`);
    if (node.status !== 'waiting_human') {
      throw new Error(`INVALID_STATE: 节点 ${input.nodeId} 当前为 ${node.status}，不在等待人工处理状态`);
    }

    if (input.action === 'skip') {
      const skipped = transitionNodeStatus({ ...node, waitingReason: undefined }, 'skipped');
      await this.appendAndBroadcast(rec, 'node.status_changed', { nodeId: input.nodeId, nodeState: skipped });
    } else if (input.action === 'cancel') {
      const cancelled = transitionNodeStatus({ ...node, waitingReason: undefined }, 'cancelled');
      await this.appendAndBroadcast(rec, 'node.status_changed', { nodeId: input.nodeId, nodeState: cancelled });
    } else {
      const notes = [...(node.pendingHandoffNotes ?? []), ...(input.guidance ? [`人工批示：${input.guidance}`] : [])];
      const nextAssignment = input.nextRoute
        ? { ...input.nextRoute, pinnedByUser: true, rationale: input.guidance ?? '人工指定重跑' }
        : node.assignment;
      const ready = transitionNodeStatus(
        {
          ...node,
          assignment: nextAssignment,
          swappedFromInitial: Boolean(input.nextRoute) || node.swappedFromInitial,
          pendingHandoffNotes: notes,
          waitingReason: undefined,
        },
        'ready',
      );
      await this.appendAndBroadcast(rec, 'node.status_changed', { nodeId: input.nodeId, nodeState: ready });
    }

    if (rec.state.status === 'needs_attention') {
      await this.appendAndBroadcast(rec, 'run.status_changed', { status: 'running' });
    }
    void this.kickDriveRun(input.runId);
    return rec.state;
  }

  private async kickDriveRun(runId: string): Promise<void> {
    if (this.activeDriveLoops.has(runId)) return this.activeDriveLoops.get(runId);
    const loop = this.driveRun(runId).finally(() => {
      if (this.activeDriveLoops.get(runId) === loop) {
        this.activeDriveLoops.delete(runId);
      }
    });
    this.activeDriveLoops.set(runId, loop);
    return loop;
  }

  private async driveRun(runId: string): Promise<void> {
    const rec = this.runs.get(runId);
    if (!rec || this.disposed) return;
    const orch = this.createOrchestratorContext();

    while (!this.disposed) {
      const state = rec.state;
      if (!state.approvedByUser || state.paused || state.status !== 'running') break;

      const readyIds = computeReadyNodeIds(state.plan.nodes, state.nodes);
      for (const nodeId of readyIds) {
        const nodeState = transitionNodeStatus(rec.state.nodes[nodeId]!, 'ready');
        await this.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState });
      }

      const toRun = Object.values(rec.state.nodes).filter((n) => n.status === 'ready');
      if (toRun.length === 0) {
        const waitingQuotaOrHuman = Object.values(rec.state.nodes).some(
          (n) => n.status === 'waiting_quota' || n.status === 'waiting_human' || n.status === 'active' || n.status === 'verifying' || n.status === 'merging',
        );
        const allTerminal = Object.values(rec.state.nodes).every((n) => TERMINAL_NODE_STATUSES.has(n.status));
        if (allTerminal && !waitingQuotaOrHuman) {
          const allOk = Object.values(rec.state.nodes).every((n) => n.status === 'succeeded' || n.status === 'skipped');
          const nextStatus = allOk ? 'awaiting_acceptance' : 'needs_attention';
          await this.emitDurableNotice(
            rec,
            allOk
              ? `协作运行 ${runId} 所有步骤已完成，请检查结果并向用户汇报总验收。`
              : `协作运行 ${runId} 部分步骤失败并进入待处理状态，请查看并决定下一步处理。`,
          );
          await this.appendAndBroadcast(rec, 'run.status_changed', { status: nextStatus });
          await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch);
        }
        break;
      }

      // Non-Git repositories serialize workspace-write steps to prevent file race corruption
      const batch = !rec.isGitRepo ? [toRun[0]!] : toRun;

      await Promise.all(
        batch.map((n) =>
          executeResilientNode(
            orch,
            rec,
            n.nodeId,
            lockNodeForAttempt,
            () => this.kickDriveRun(runId),
          ),
        ),
      );
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    for (const timer of this.wakeupTimers) {
      clearTimeout(timer);
    }
    this.wakeupTimers.clear();
    for (const { abort } of this.activeSessions.values()) {
      abort.abort();
    }
    this.activeSessions.clear();
    await Promise.allSettled([...this.activeDriveLoops.values()]);
    for (const rec of this.runs.values()) {
      await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch).catch(() => {});
    }
  }
}
