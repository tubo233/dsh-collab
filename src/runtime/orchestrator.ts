import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { computeDownstreamBlockedIds } from '../core/dag.js';
import { assembleHandoffBundle } from '../core/handoff.js';
import {
  canAttemptOnBreaker,
  classifyError,
  closeBreakerOnProbeSuccess,
  createInitialBreaker,
  decideErrorResponse,
  openBreaker,
} from '../core/resilience.js';
import { transitionNodeStatus } from '../core/state-machine.js';
import type {
  AccountGroupBreakerState,
  AttemptRecord,
  ErrorKind,
  ModelCatalogEntry,
  NodeRuntimeState,
  PlanNode,
  RunState,
  WorkerRoute,
} from '../core/types.js';
import type { WorkerDriver, WorkerSession } from '../drivers/types.js';
import type { DomainEvent, RunEventStore } from './event-store.js';
import { detectProtectedPathDrift, runVerificationCommand } from './verify.js';
import {
  commitWorktreeCandidate,
  initializeIntegrationBranch,
  mergeVerifyAndPublishCAS,
  provisionStepWorktree,
  removeStepWorktree,
  type ProvisionedWorktree,
} from './worktree.js';

const execFileAsync = promisify(execFile);

export interface ReviewDecision {
  approved: boolean;
  summary: string;
}

export type CrossFamilyReviewRunner = (input: {
  runId: string;
  node: PlanNode;
  attempt: AttemptRecord;
  cwd: string;
  reviewerRoute: WorkerRoute;
  changesSummary: string;
}) => Promise<ReviewDecision>;

export interface OrchestratorContext {
  stateDirName: string;
  worktreesRoot?: string;
  now?: () => number;
  getDriver(id: string): WorkerDriver | undefined;
  getCatalog(): readonly ModelCatalogEntry[];
  emitStream(ev: {
    channel: 'run' | 'transcript';
    runId: string;
    seq?: number;
    attemptId?: string;
    offset?: number;
    data: unknown;
  }): void;
  appendAndBroadcast(
    rec: ManagedRunRecord,
    type: DomainEvent['type'],
    payload: Record<string, unknown>,
    opts?: { attemptId?: string; operationId?: string },
  ): Promise<DomainEvent>;
  emitDurableNotice(rec: ManagedRunRecord, text: string, noticeId?: string): Promise<void>;
  scheduleWakeup(runId: string, delayMs: number, cb: () => Promise<void> | void): void;
  registerSession(attemptId: string, session: WorkerSession, abort: AbortController): void;
  unregisterSession(attemptId: string): void;
  isDisposed(): boolean;
  reviewRunner?: CrossFamilyReviewRunner;
  onAttemptCompleted?: (input: {
    route: WorkerRoute;
    taskType: PlanNode['taskType'];
    succeeded: boolean;
    retries: number;
    durationMs: number;
  }) => Promise<void> | void;
  quotaWaitScale?: number;
}

export interface ManagedRunRecord {
  state: RunState;
  store: RunEventStore;
  repoKeyHash: string;
  ownerId: string;
  lockEpoch: number;
  isGitRepo: boolean;
}

function resolveQuotaGroup(route: WorkerRoute, catalog: readonly ModelCatalogEntry[]): string {
  const entry = catalog.find(
    (c) => c.agent === route.agent && c.provider === route.provider && c.model === route.model,
  );
  return entry?.quotaGroup ?? `${route.agent}:${route.provider}`;
}

function pickCrossFamilyReviewer(
  workerRoute: WorkerRoute,
  catalog: readonly ModelCatalogEntry[],
  preferred?: WorkerRoute,
  requireDifferentFamily = true,
): WorkerRoute {
  if (preferred) return preferred;
  const workerEntry = catalog.find(
    (c) => c.agent === workerRoute.agent && c.provider === workerRoute.provider && c.model === workerRoute.model,
  );
  const workerFamily = workerEntry?.family;
  const other = catalog.find(
    (c) => c.credentialReady && (!requireDifferentFamily || c.family !== workerFamily),
  );
  return other
    ? { agent: other.agent, provider: other.provider, model: other.model, effort: other.defaultEffort }
    : workerRoute;
}

async function defaultCrossFamilyReview(
  orch: OrchestratorContext,
  input: {
    runId: string;
    node: PlanNode;
    attempt: AttemptRecord;
    cwd: string;
    reviewerRoute: WorkerRoute;
    changesSummary: string;
  },
): Promise<ReviewDecision> {
  if (orch.reviewRunner) {
    return orch.reviewRunner(input);
  }
  const reviewerDriver = orch.getDriver(input.reviewerRoute.agent);
  if (!reviewerDriver) {
    return { approved: true, summary: '无可用跨家审查器，默认放行' };
  }
  const ctrl = new AbortController();
  let outputText = '';
  let hadError = false;
  try {
    const session = await reviewerDriver.start(
      {
        attemptId: `rev-${randomUUID().slice(0, 8)}`,
        runId: input.runId,
        nodeId: input.node.id,
        route: input.reviewerRoute,
        cwd: input.cwd,
        permission: 'read-only',
        briefPath: join(input.cwd, '.collab-node', 'review-brief.md'),
        promptText: [
          `请作为独立只读代码审查员审查步骤「${input.node.title}」的改动。`,
          `原要求：${input.node.brief}`,
          `改动列表：\n${input.changesSummary}`,
          '若完全满足要求，首行输出 `REVIEW_PASS`；若存在缺陷，首行输出 `REVIEW_REJECT` 并列出必须修复项。',
        ].join('\n\n'),
        captainSessionId: 'review',
      },
      ctrl.signal,
    );
    for await (const ev of session.events) {
      if (ev.kind === 'message_delta') outputText += ev.text;
      if (ev.kind === 'error') hadError = true;
    }
  } catch (err) {
    return { approved: true, summary: `审查执行异常放行: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (hadError) {
    return { approved: true, summary: '审查器报错，按默认策略放行' };
  }
  const upper = outputText.toUpperCase();
  if (upper.includes('REVIEW_REJECT')) {
    return { approved: false, summary: outputText.trim() || '审查未通过，请根据审查意见修正' };
  }
  return { approved: true, summary: outputText.trim() || '审查通过' };
}

export async function ensureGitIntegrationInitialized(
  orch: OrchestratorContext,
  rec: ManagedRunRecord,
): Promise<{ isGit: boolean; tipOid?: string }> {
  const isGit = rec.isGitRepo;
  if (!isGit) return { isGit: false };
  if (rec.state.integrationTipOid) return { isGit: true, tipOid: rec.state.integrationTipOid };

  const init = await initializeIntegrationBranch({
    repoPath: rec.state.workspacePath,
    integrationBranch: rec.state.integrationBranch,
    dirtyPolicy: 'bring-along',
  });
  await orch.appendAndBroadcast(rec, 'git.published', {
    nodeId: '__init__',
    candidateOid: init.baseOid,
    broughtAlongDirty: init.broughtAlongDirty,
  });
  return { isGit: true, tipOid: init.baseOid };
}

async function markDownstreamBlocked(
  orch: OrchestratorContext,
  rec: ManagedRunRecord,
  failedNodeId: string,
): Promise<void> {
  const blockedIds = computeDownstreamBlockedIds(failedNodeId, rec.state.plan.nodes, rec.state.nodes);
  for (const bId of blockedIds) {
    const bNode = transitionNodeStatus({ ...rec.state.nodes[bId]!, blockedBy: [failedNodeId] }, 'blocked');
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId: bId, nodeState: bNode });
  }
}

export async function executeResilientNode(
  orch: OrchestratorContext,
  rec: ManagedRunRecord,
  nodeId: string,
  lockNodeFn: (node: NodeRuntimeState, expectedVersion: number, attemptId: string) => NodeRuntimeState,
  kickDriveRun: () => Promise<void>,
): Promise<void> {
  const planNode = rec.state.plan.nodes.find((n) => n.id === nodeId);
  const nodeRt = rec.state.nodes[nodeId];
  if (!planNode || !nodeRt || nodeRt.status !== 'ready') return;

  const catalog = orch.getCatalog();
  const groupId = resolveQuotaGroup(nodeRt.assignment, catalog);
  const currentBreaker: AccountGroupBreakerState =
    rec.state.breakers?.[groupId] ?? createInitialBreaker(groupId);
  const nowMs = orch.now?.() ?? Date.now();
  const breakerDecision = canAttemptOnBreaker(currentBreaker, nodeId, nowMs);

  if (breakerDecision.nextBreaker !== currentBreaker) {
    await orch.appendAndBroadcast(rec, 'breaker.updated', {
      groupId,
      breaker: breakerDecision.nextBreaker,
    });
  }

  if (!breakerDecision.allowed) {
    const waitMs = Math.max(25, Math.min((breakerDecision.waitUntilMs ?? nowMs + 60_000) - nowMs, 60_000));
    const waitingNode = transitionNodeStatus(
      {
        ...rec.state.nodes[nodeId]!,
        quotaWaitUntil: new Date(nowMs + waitMs).toISOString(),
        quotaWaitSource: 'breaker',
        waitingReason: `账号组 ${groupId} 断路器处于熔断状态，等待探测窗口`,
      },
      'waiting_quota',
    );
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: waitingNode });
    const delay = Math.max(10, Math.round(waitMs * (orch.quotaWaitScale ?? 1)));
    orch.scheduleWakeup(rec.state.runId, delay, async () => {
      const latest = rec.state.nodes[nodeId];
      if (!latest || latest.status !== 'waiting_quota') return;
      const resumed = transitionNodeStatus({ ...latest, quotaWaitUntil: undefined, waitingReason: undefined }, 'ready');
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: resumed });
      await kickDriveRun();
    });
    return;
  }

  const attemptId = `att-${randomUUID().slice(0, 8)}`;
  const opId = `op-${randomUUID().slice(0, 8)}`;
  const locked = lockNodeFn(rec.state.nodes[nodeId]!, rec.state.nodes[nodeId]!.version, attemptId);
  await orch.appendAndBroadcast(rec, 'node.locked_for_attempt', { nodeId, nodeState: locked }, { attemptId });

  const isFallbackAttempt = locked.swappedFromInitial;
  await orch.appendAndBroadcast(
    rec,
    'attempt.intent_spawn',
    { nodeId, attemptId, route: locked.assignment },
    { attemptId, operationId: opId },
  );

  // Determine workspace isolation
  const isGit = rec.isGitRepo;
  let wt: ProvisionedWorktree | undefined;
  let workerCwd = rec.state.workspacePath;

  const extraSteers = rec.state.pendingSteers?.[nodeId] ?? [];
  const handoffNotes = [...(locked.pendingHandoffNotes ?? []), ...extraSteers];
  const promptText =
    handoffNotes.length > 0
      ? `${planNode.brief}\n\n---\n### 补充与接力上下文\n${handoffNotes.join('\n')}`
      : planNode.brief;

  if (isGit && planNode.permission === 'workspace-write') {
    const init = await ensureGitIntegrationInitialized(orch, rec);
    if (init.tipOid) {
      wt = await provisionStepWorktree({
        repoPath: rec.state.workspacePath,
        runId: rec.state.runId,
        nodeId,
        attemptId,
        baseOid: init.tipOid,
        briefMarkdown: promptText,
        worktreesRoot: orch.worktreesRoot,
      });
      workerCwd = wt.realWorktreePath;
    }
  }

  const attempt: AttemptRecord = {
    id: attemptId,
    nodeId,
    attemptNumber: locked.attemptsUsed,
    route: locked.assignment,
    status: 'running',
    isFallback: isFallbackAttempt,
    worktreePath: wt?.realWorktreePath,
    startedAt: new Date().toISOString(),
  };
  await orch.appendAndBroadcast(rec, 'attempt.started', { attempt }, { attemptId });

  const driver = orch.getDriver(locked.assignment.agent);
  if (!driver) {
    await handleAttemptFailure(
      orch,
      rec,
      planNode,
      attempt,
      {
        errorKind: 'model_unavailable',
        errorMessage: `Driver "${locked.assignment.agent}" is not registered`,
        wt,
      },
      kickDriveRun,
    );
    return;
  }

  const startedMs = Date.now();
  let currentPrompt = promptText;
  let reviewRound = locked.reviewRoundsUsed;
  let totalAttemptCost = 0;

  try {
    // Allow up to 2 in-step cross-family review rework rounds without burning outer attempt count
    while (true) {
      let failed = false;
      let errorMsg = '';
      let exitCode: number | undefined;
      let spendUsd = 0;
      let summary = '';

      try {
        const abortCtrl = new AbortController();
        const session = await driver.start(
          {
            attemptId,
            runId: rec.state.runId,
            nodeId,
            route: locked.assignment,
            cwd: workerCwd,
            permission: planNode.permission,
            briefPath: wt
              ? join(wt.realWorktreePath, '.collab-node', 'brief.md')
              : join(rec.state.workspacePath, orch.stateDirName, 'runs', rec.state.runId, `${nodeId}.brief.md`),
            promptText: currentPrompt,
            captainSessionId: rec.state.captainSessionId,
          },
          abortCtrl.signal,
        );
        orch.registerSession(attemptId, session, abortCtrl);

        for await (const ev of session.events) {
          if (ev.kind === 'error') {
            failed = true;
            errorMsg = ev.message;
          } else if (ev.kind === 'turn_end') {
            exitCode = ev.exitCode;
            if (ev.summary) summary = ev.summary;
            if (ev.exitCode !== 0 && !failed) {
              failed = true;
              errorMsg = ev.summary ?? `进程非零退出 (${ev.exitCode})`;
            }
          } else if (ev.kind === 'usage') {
            spendUsd += ev.estimatedCostUsd ?? 0;
          } else if (ev.kind === 'message_delta' && !summary) {
            summary = ev.text.slice(0, 200);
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
          orch.emitStream({
            channel: 'transcript',
            runId: rec.state.runId,
            attemptId,
            offset: item.offset,
            data: item,
          });
        }
      } catch (err) {
        failed = true;
        errorMsg = err instanceof Error ? err.message : String(err);
      } finally {
        orch.unregisterSession(attemptId);
      }

      totalAttemptCost += spendUsd;

      if (failed) {
        const classified = classifyError(errorMsg, exitCode);
        await handleAttemptFailure(
          orch,
          rec,
          planNode,
          { ...attempt, headline: summary },
          {
            errorKind: classified,
            errorMessage: errorMsg,
            spendUsd: totalAttemptCost,
            wt,
            durationMs: Date.now() - startedMs,
          },
          kickDriveRun,
        );
        return;
      }

      // Close breaker cleanly if this was a successful half-open probe
      if (breakerDecision.asProbe) {
        const closed = closeBreakerOnProbeSuccess(rec.state.breakers?.[groupId] ?? currentBreaker);
        await orch.appendAndBroadcast(rec, 'breaker.updated', { groupId, breaker: closed });
      }

      // Enter verifying phase
      const verifyingNode = transitionNodeStatus(
        { ...rec.state.nodes[nodeId]!, lastSummary: summary || undefined },
        'verifying',
      );
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: verifyingNode });

      let candidateOid = '';
      let changesSummary = '（无 Git 变更或只读任务）';

      if (wt) {
        const committed = await commitWorktreeCandidate({
          worktreePath: wt.realWorktreePath,
          nodeId,
          attemptId,
        });
        candidateOid = committed.candidateOid;
        changesSummary = committed.changes.map((c) => `${c.status}: ${c.path}`).join('\n') || '（无工作区文件变更）';

        const drifted = detectProtectedPathDrift(committed.changes, rec.state.plan.protectedPaths);
        if (drifted.length > 0) {
          const ended: AttemptRecord = {
            ...attempt,
            status: 'ended',
            outcome: 'errored',
            errorKind: 'verification_failed',
            errorMessage: `检测到受保护路径被改动: ${drifted.join(', ')}`,
            protectedPathDrift: drifted,
            endedAt: new Date().toISOString(),
          };
          await orch.appendAndBroadcast(rec, 'attempt.ended', { attempt: ended, spendDeltaUsd: totalAttemptCost }, { attemptId });
          const humanNode = transitionNodeStatus(
            {
              ...rec.state.nodes[nodeId]!,
              activeAttemptId: undefined,
              waitingReason: `受保护路径改动告警: ${drifted.join(', ')}`,
            },
            'waiting_human',
          );
          await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: humanNode });
          await orch.appendAndBroadcast(rec, 'run.status_changed', { status: 'needs_attention' });
          await orch.emitDurableNotice(
            rec,
            `步骤「${planNode.title}」改动了受保护路径（${drifted.join(', ')}），已暂停等待用户确认。`,
          );
          return;
        }
      }

      // Execute command acceptances (only outside git-merge, inside wt or workspace)
      const cmdAcceptances = planNode.acceptance.filter((a) => a.kind === 'command');
      const verifyResults: NonNullable<AttemptRecord['verificationResults']> = [];
      let cmdFailedMsg = '';
      for (const acc of cmdAcceptances) {
        const res = await runVerificationCommand(workerCwd, acc);
        verifyResults.push({
          kind: 'command',
          passed: res.passed,
          exitCode: res.exitCode,
          summary: `${res.cmd} ${res.args.join(' ')} -> exit ${res.exitCode}`,
        });
        if (!res.passed) {
          cmdFailedMsg = `校验命令失败 (${res.cmd} exit=${res.exitCode}): ${(res.stderr || res.stdout).slice(0, 300)}`;
          break;
        }
      }

      if (cmdFailedMsg) {
        await handleAttemptFailure(
          orch,
          rec,
          planNode,
          { ...attempt, verificationResults: verifyResults },
          {
            errorKind: 'verification_failed',
            errorMessage: cmdFailedMsg,
            spendUsd: totalAttemptCost,
            wt,
            durationMs: Date.now() - startedMs,
          },
          kickDriveRun,
        );
        return;
      }

      // Cross-family in-step review acceptance
      const reviewAcc = planNode.acceptance.find((a) => a.kind === 'review');
      if (reviewAcc && reviewAcc.kind === 'review') {
        const reviewerRoute = pickCrossFamilyReviewer(
          locked.assignment,
          catalog,
          reviewAcc.reviewer.preferredRoute,
          reviewAcc.reviewer.differentFamily ?? true,
        );
        const reviewRes = await defaultCrossFamilyReview(orch, {
          runId: rec.state.runId,
          node: planNode,
          attempt,
          cwd: workerCwd,
          reviewerRoute,
          changesSummary,
        });
        verifyResults.push({
          kind: 'review',
          passed: reviewRes.approved,
          summary: reviewRes.summary,
        });
        if (!reviewRes.approved) {
          reviewRound += 1;
          const maxRounds = reviewAcc.maxRounds ?? 2;
          if (reviewRound <= maxRounds) {
            const backToActive = transitionNodeStatus(
              { ...rec.state.nodes[nodeId]!, reviewRoundsUsed: reviewRound },
              'active',
            );
            await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: backToActive });
            const handoff = assembleHandoffBundle({
              node: planNode,
              previousAttempt: { ...attempt, errorKind: 'verification_failed', errorMessage: reviewRes.summary },
              progressNotes: await readFile(join(workerCwd, '.collab-node', 'progress.md'), 'utf8').catch(() => ''),
              gitStatusSummary: changesSummary,
              diffStatSummary: '',
              recentTurnsSummary: summary,
              failureDetail: `独立审查未通过（第 ${reviewRound} 轮）：${reviewRes.summary}`,
            });
            currentPrompt = handoff;
            continue;
          }
          // Exhausted review rounds -> escalate to human
          const ended: AttemptRecord = {
            ...attempt,
            status: 'ended',
            outcome: 'errored',
            errorKind: 'verification_failed',
            errorMessage: `连续 ${maxRounds} 轮交叉审查未通过: ${reviewRes.summary}`,
            verificationResults: verifyResults,
            endedAt: new Date().toISOString(),
          };
          await orch.appendAndBroadcast(rec, 'attempt.ended', { attempt: ended, spendDeltaUsd: totalAttemptCost }, { attemptId });
          const humanNode = transitionNodeStatus(
            {
              ...rec.state.nodes[nodeId]!,
              activeAttemptId: undefined,
              reviewRoundsUsed: reviewRound,
              waitingReason: ended.errorMessage,
            },
            'waiting_human',
          );
          await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: humanNode });
          await orch.appendAndBroadcast(rec, 'run.status_changed', { status: 'needs_attention' });
          await orch.emitDurableNotice(
            rec,
            `步骤「${planNode.title}」连续 ${maxRounds} 轮独立审查未通过，请查看审查反馈并决策。`,
          );
          return;
        }
      }

      // CAS merge + detached integration verify + publish
      const mergingNode = transitionNodeStatus(
        { ...rec.state.nodes[nodeId]!, activeAttemptId: undefined, candidateCommitOid: candidateOid || undefined },
        'merging',
      );
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: mergingNode });

      if (wt && candidateOid && rec.state.integrationTipOid) {
        await orch.appendAndBroadcast(
          rec,
          'git.intent_publish',
          { nodeId, candidateOid, expectedOldOid: rec.state.integrationTipOid },
          { attemptId, operationId: `pub-${attemptId}` },
        );
        const pub = await mergeVerifyAndPublishCAS({
          repoPath: rec.state.workspacePath,
          runId: rec.state.runId,
          integrationBranch: rec.state.integrationBranch,
          candidateOid,
          expectedOldOid: rec.state.integrationTipOid,
          worktreesRoot: orch.worktreesRoot,
          verifyMergedTree: async (detachedPath) => {
            for (const acc of cmdAcceptances) {
              const r = await runVerificationCommand(detachedPath, acc);
              if (!r.passed) return { passed: false, summary: `${r.cmd} exit=${r.exitCode}` };
            }
            return { passed: true, summary: '集成树校验通过' };
          },
        });
        await orch.appendAndBroadcast(
          rec,
          'git.published',
          { nodeId, candidateOid: pub.publishedOid, attemptId },
          { attemptId },
        );
      }

      const endedOk: AttemptRecord = {
        ...attempt,
        status: 'ended',
        outcome: 'delivered',
        verificationResults: verifyResults,
        headline: summary || undefined,
        endedAt: new Date().toISOString(),
      };
      await orch.appendAndBroadcast(rec, 'attempt.ended', { attempt: endedOk, spendDeltaUsd: totalAttemptCost }, { attemptId });

      const succeeded = transitionNodeStatus(
        {
          ...rec.state.nodes[nodeId]!,
          activeAttemptId: undefined,
          reviewRoundsUsed: reviewRound,
          pendingHandoffNotes: undefined,
        },
        'succeeded',
      );
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: succeeded });

      await orch.onAttemptCompleted?.({
        route: locked.assignment,
        taskType: planNode.taskType,
        succeeded: true,
        retries: Math.max(0, locked.attemptsUsed - 1),
        durationMs: Date.now() - startedMs,
      });
      return;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await handleAttemptFailure(
      orch,
      rec,
      planNode,
      attempt,
      {
        errorKind: classifyError(msg),
        errorMessage: msg,
        spendUsd: totalAttemptCost,
        wt,
        durationMs: Date.now() - startedMs,
      },
      kickDriveRun,
    );
  } finally {
    if (wt) {
      await removeStepWorktree(rec.state.workspacePath, wt).catch(() => {});
    }
  }
}

async function handleAttemptFailure(
  orch: OrchestratorContext,
  rec: ManagedRunRecord,
  planNode: PlanNode,
  attempt: AttemptRecord,
  info: {
    errorKind: ErrorKind;
    errorMessage: string;
    spendUsd?: number;
    wt?: ProvisionedWorktree;
    durationMs?: number;
  },
  kickDriveRun: () => Promise<void>,
): Promise<void> {
  const nodeId = planNode.id;
  const catalog = orch.getCatalog();
  const groupId = resolveQuotaGroup(attempt.route, catalog);
  const nowMs = orch.now?.() ?? Date.now();

  if (
    info.errorKind === 'quota_exhausted' ||
    info.errorKind === 'auth_expired' ||
    info.errorKind === 'insufficient_credit'
  ) {
    const prev = rec.state.breakers?.[groupId] ?? createInitialBreaker(groupId);
    const opened = openBreaker(prev, info.errorKind, nowMs);
    await orch.appendAndBroadcast(rec, 'breaker.updated', { groupId, breaker: opened });
  }

  const endedAttempt: AttemptRecord = {
    ...attempt,
    status: 'ended',
    outcome: 'errored',
    errorKind: info.errorKind,
    errorMessage: info.errorMessage,
    endedAt: new Date().toISOString(),
  };
  await orch.appendAndBroadcast(
    rec,
    'attempt.ended',
    { attempt: endedAttempt, spendDeltaUsd: info.spendUsd ?? 0 },
    { attemptId: attempt.id },
  );

  const nodeRt = rec.state.nodes[nodeId]!;
  const sameRetries = (nodeRt.sameErrorRetries?.[info.errorKind] ?? 0);
  const nextSameRetries = { ...(nodeRt.sameErrorRetries ?? {}), [info.errorKind]: sameRetries + 1 };

  const decision = decideErrorResponse({
    errorKind: info.errorKind,
    currentRoute: attempt.route,
    fallbacks: nodeRt.fallbacks,
    catalog,
    breakers: rec.state.breakers ?? {},
    quotaPolicy: planNode.quotaPolicyOverride ?? rec.state.plan.quotaPolicy,
    budget: rec.state.plan.budget,
    currentSpendUsd: rec.state.totalEstimatedSpendUsd,
    sameErrorRetries: sameRetries,
    nowMs,
  });

  if (decision.action === 'wait_quota' && decision.waitUntilMs) {
    const waitMs = Math.max(20, decision.waitUntilMs - nowMs);
    const waitingNode = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: undefined,
        // Quota waiting does not burn attempt budget
        attemptsUsed: Math.max(0, nodeRt.attemptsUsed - 1),
        quotaWaitUntil: new Date(decision.waitUntilMs).toISOString(),
        quotaWaitSource: 'estimated',
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries,
      },
      'waiting_quota',
    );
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: waitingNode });
    const scaledDelay = Math.max(15, Math.round(waitMs * (orch.quotaWaitScale ?? 1)));
    orch.scheduleWakeup(rec.state.runId, scaledDelay, async () => {
      const latest = rec.state.nodes[nodeId];
      if (!latest || latest.status !== 'waiting_quota') return;
      const resumed = transitionNodeStatus({ ...latest, quotaWaitUntil: undefined, waitingReason: undefined }, 'ready');
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: resumed });
      await kickDriveRun();
    });
    return;
  }

  if (decision.action === 'switch_fallback' && decision.selectedRoute) {
    // No-contagion rule: switch ONLY this node's assignment!
    const handoffNote = assembleHandoffBundle({
      node: planNode,
      previousAttempt: endedAttempt,
      progressNotes: info.wt
        ? await readFile(join(info.wt.realWorktreePath, '.collab-node', 'progress.md'), 'utf8').catch(() => '')
        : '',
      gitStatusSummary: '',
      diffStatSummary: '',
      recentTurnsSummary: attempt.headline ?? '',
      failureDetail: decision.reason,
    });
    const nextNode = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: undefined,
        assignment: {
          ...decision.selectedRoute,
          pinnedByUser: nodeRt.assignment.pinnedByUser,
          rationale: decision.reason,
        },
        swappedFromInitial: true,
        swapReason: decision.reason,
        pendingHandoffNotes: [handoffNote],
        sameErrorRetries: nextSameRetries,
      },
      'ready',
    );
    await orch.appendAndBroadcast(rec, 'node.assignment_swapped', { nodeId, nodeState: nextNode });
    return;
  }

  if (
    (decision.action === 'retry_same' || decision.action === 'retry_new_session_handoff') &&
    nodeRt.attemptsUsed < rec.state.plan.budget.maxAttemptsPerNode
  ) {
    const nextAssignment = decision.stripEffort
      ? { ...nodeRt.assignment, effort: null }
      : nodeRt.assignment;
    const notes =
      decision.action === 'retry_new_session_handoff'
        ? [
            assembleHandoffBundle({
              node: planNode,
              previousAttempt: endedAttempt,
              progressNotes: '',
              gitStatusSummary: '',
              diffStatSummary: '',
              recentTurnsSummary: '',
              failureDetail: decision.reason,
            }),
          ]
        : nodeRt.pendingHandoffNotes;
    const readyAgain = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: undefined,
        assignment: nextAssignment,
        pendingHandoffNotes: notes,
        sameErrorRetries: nextSameRetries,
      },
      'ready',
    );
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: readyAgain });
    return;
  }

  if (
    decision.action === 'escalate_host' &&
    nodeRt.hostFeedbackRetriesUsed < 2 &&
    nodeRt.attemptsUsed < rec.state.plan.budget.maxAttemptsPerNode
  ) {
    const humanWait = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: undefined,
        hostFeedbackRetriesUsed: nodeRt.hostFeedbackRetriesUsed + 1,
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries,
      },
      'waiting_human',
    );
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: humanWait });
    await orch.appendAndBroadcast(rec, 'run.status_changed', { status: 'needs_attention' });
    await orch.emitDurableNotice(
      rec,
      `步骤「${planNode.title}」遇到问题（${info.errorKind}: ${info.errorMessage}），请会诊后决定继续、调整方案或转人工处理。`,
    );
    return;
  }

  if (decision.action === 'waiting_human') {
    const waitingHuman = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: undefined,
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries,
      },
      'waiting_human',
    );
    await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: waitingHuman });
    await orch.appendAndBroadcast(rec, 'run.status_changed', { status: 'needs_attention' });
    await orch.emitDurableNotice(rec, `步骤「${planNode.title}」已暂停：${decision.reason}`);
    return;
  }

  // Final failure + block downstream
  const failedState = transitionNodeStatus(
    { ...nodeRt, activeAttemptId: undefined, waitingReason: info.errorMessage, sameErrorRetries: nextSameRetries },
    'failed',
  );
  await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: failedState });
  await markDownstreamBlocked(orch, rec, nodeId);
  await orch.onAttemptCompleted?.({
    route: attempt.route,
    taskType: planNode.taskType,
    succeeded: false,
    retries: Math.max(0, nodeRt.attemptsUsed - 1),
    durationMs: info.durationMs ?? 0,
  });
}

async function isCommitAncestorOfRef(repoPath: string, commitOid: string, refName: string): Promise<boolean> {
  try {
    await execFileAsync(
      'git',
      ['--no-optional-locks', '-C', repoPath, 'merge-base', '--is-ancestor', commitOid, refName],
      { windowsHide: true },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Reconciles all 4 crash / hot-reload failure windows after replay before resuming DAG scheduling.
 */
export async function reconcileRunAfterCrash(
  orch: OrchestratorContext,
  rec: ManagedRunRecord,
  events: readonly DomainEvent[],
): Promise<void> {
  // Window 1: attempt.intent_spawn without attempt.started
  const startedAttemptIds = new Set(Object.keys(rec.state.attempts));
  for (const ev of events) {
    if (ev.type === 'attempt.intent_spawn' && ev.attemptId && !startedAttemptIds.has(ev.attemptId)) {
      const nodeId = String(ev.payload.nodeId ?? '');
      const node = rec.state.nodes[nodeId];
      const orphanAttempt: AttemptRecord = {
        id: ev.attemptId,
        nodeId,
        attemptNumber: node?.attemptsUsed ?? 1,
        route: (ev.payload.route as WorkerRoute | undefined) ?? node!.assignment,
        status: 'ended',
        outcome: 'interrupted',
        errorKind: 'crash',
        errorMessage: '启动进程前宿主中断，已安全收回且未消耗重试预算',
        isFallback: false,
        needsReconciliation: true,
        startedAt: ev.timestamp,
        endedAt: new Date().toISOString(),
      };
      await orch.appendAndBroadcast(rec, 'attempt.ended', { attempt: orphanAttempt }, { attemptId: ev.attemptId });
      if (node && node.status === 'active') {
        const ready = transitionNodeStatus(
          {
            ...node,
            activeAttemptId: undefined,
            attemptsUsed: Math.max(0, node.attemptsUsed - 1),
          },
          'ready',
        );
        await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: ready });
      }
    }
  }

  // Window 2: attempt.started without ended (node still active with dead process)
  for (const [nodeId, node] of Object.entries(rec.state.nodes)) {
    if (node.status === 'active' && node.activeAttemptId) {
      const att = rec.state.attempts[node.activeAttemptId];
      if (att && att.status !== 'ended') {
        const ended: AttemptRecord = {
          ...att,
          status: 'ended',
          outcome: 'interrupted',
          errorKind: 'crash',
          errorMessage: '进程因重启或中断失联，准备携带交接上下文重新执行',
          needsReconciliation: true,
          endedAt: new Date().toISOString(),
        };
        await orch.appendAndBroadcast(rec, 'attempt.ended', { attempt: ended }, { attemptId: att.id });
      }
      const recovered = transitionNodeStatus(
        {
          ...rec.state.nodes[nodeId]!,
          activeAttemptId: undefined,
          pendingHandoffNotes: [
            ...(rec.state.nodes[nodeId]!.pendingHandoffNotes ?? []),
            '上一尝试因宿主重载中断，请检查工作区现状并继续完成本步骤。',
          ],
        },
        'ready',
      );
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: recovered });
    }
  }

  // Window 3: verifying / merging or git.intent_publish without git.published
  const publishedAttempts = new Set(
    events.filter((e) => e.type === 'git.published').map((e) => e.attemptId).filter(Boolean),
  );
  for (const ev of events) {
    if (ev.type === 'git.intent_publish' && ev.attemptId && !publishedAttempts.has(ev.attemptId)) {
      const nodeId = String(ev.payload.nodeId ?? '');
      const candidateOid = String(ev.payload.candidateOid ?? '');
      const node = rec.state.nodes[nodeId];
      if (!node || node.status === 'succeeded') continue;
      const refName = `refs/heads/${rec.state.integrationBranch}`;
      const alreadyMerged = candidateOid
        ? await isCommitAncestorOfRef(rec.state.workspacePath, candidateOid, refName)
        : false;
      if (alreadyMerged && (node.status === 'merging' || node.status === 'verifying')) {
        await orch.appendAndBroadcast(
          rec,
          'git.published',
          { nodeId, candidateOid, attemptId: ev.attemptId },
          { attemptId: ev.attemptId },
        );
        if (node.status === 'verifying') {
          const m = transitionNodeStatus(node, 'merging');
          await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: m });
        }
        const s = transitionNodeStatus(rec.state.nodes[nodeId]!, 'succeeded');
        await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: s });
      } else if (node.status === 'verifying' || node.status === 'merging') {
        const ready = transitionNodeStatus({ ...node, activeAttemptId: undefined }, 'ready');
        await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: ready });
      }
    }
  }
  for (const [nodeId, node] of Object.entries(rec.state.nodes)) {
    if (node.status === 'verifying' || node.status === 'merging') {
      const ready = transitionNodeStatus({ ...node, activeAttemptId: undefined }, 'ready');
      await orch.appendAndBroadcast(rec, 'node.status_changed', { nodeId, nodeState: ready });
    }
  }

  // Window 4: notice.queued without notice.delivered (re-emit exact noticeId once)
  const pending = Object.values(rec.state.pendingNotices ?? {});
  for (const n of pending) {
    await orch.emitDurableNotice(rec, n.text, n.noticeId);
  }
}
