import type {
  AttemptOutcome,
  AttemptStatus,
  CandidateAssignment,
  NodeRuntimeState,
  NodeStatus,
  RunState,
  RunStatus,
  WorkerRoute,
} from './types.js';

export const NODE_TRANSITIONS: Record<NodeStatus, readonly NodeStatus[]> = {
  planned: ['ready', 'blocked', 'skipped', 'cancelled'],
  ready: ['active', 'waiting_quota', 'cancelled'],
  active: ['ready', 'verifying', 'waiting_quota', 'waiting_human', 'failed', 'cancelled'],
  waiting_quota: ['ready', 'active', 'waiting_human', 'cancelled'],
  verifying: ['ready', 'merging', 'active', 'waiting_human', 'failed', 'cancelled'],
  merging: ['ready', 'succeeded', 'waiting_human', 'failed', 'cancelled'],
  waiting_human: ['planned', 'ready', 'active', 'verifying', 'merging', 'succeeded', 'failed', 'skipped', 'cancelled'],
  blocked: ['planned', 'skipped', 'cancelled'],
  succeeded: [],
  failed: [],
  cancelled: [],
  skipped: [],
};

export const ATTEMPT_TRANSITIONS: Record<AttemptStatus, readonly AttemptStatus[]> = {
  starting: ['running', 'ended'],
  running: ['awaiting_permission', 'awaiting_input', 'paused', 'ended'],
  awaiting_permission: ['running', 'paused', 'ended'],
  awaiting_input: ['running', 'paused', 'ended'],
  paused: ['running', 'ended'],
  ended: [],
};

export const RUN_TRANSITIONS: Record<RunStatus, readonly RunStatus[]> = {
  drafting: ['awaiting_approval', 'cancelled'],
  awaiting_approval: ['running', 'drafting', 'cancelled'],
  running: ['paused', 'needs_attention', 'finishing', 'cancelled', 'failed'],
  paused: ['running', 'cancelled', 'failed'],
  needs_attention: ['running', 'paused', 'finishing', 'cancelled', 'failed'],
  finishing: ['awaiting_acceptance', 'needs_attention', 'failed', 'cancelled'],
  awaiting_acceptance: ['completed', 'needs_attention', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};

export const TERMINAL_NODE_STATUSES: ReadonlySet<NodeStatus> = new Set([
  'succeeded',
  'failed',
  'cancelled',
  'skipped',
]);

export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  'completed',
  'failed',
  'cancelled',
]);

export function canTransitionNode(from: NodeStatus, to: NodeStatus): boolean {
  return NODE_TRANSITIONS[from].includes(to);
}

export function transitionNodeStatus(node: NodeRuntimeState, to: NodeStatus): NodeRuntimeState {
  if (!canTransitionNode(node.status, to)) {
    throw new Error(`INVALID_NODE_TRANSITION: ${node.nodeId} cannot move ${node.status} -> ${to}`);
  }
  return {
    ...node,
    status: to,
    version: node.version + 1,
  };
}

/**
 * CAS race between scheduler starting a node (`ready -> active`) and user swapping an unstarted assignment.
 * Only allowed in `planned`, `ready`, or `blocked`, and `expectedVersion` must match.
 */
export function swapUnstartedAssignment(
  node: NodeRuntimeState,
  expectedVersion: number,
  nextRoute: WorkerRoute,
  reason = '用户手动更换执行者',
): NodeRuntimeState {
  if (node.version !== expectedVersion) {
    throw new Error(`VERSION_CONFLICT: 节点 ${node.nodeId} 状态已变（当前版本 ${node.version}，预期 ${expectedVersion}）`);
  }
  if (node.status !== 'planned' && node.status !== 'ready' && node.status !== 'blocked') {
    throw new Error(`INVALID_STATE: 节点 ${node.nodeId} 处于 ${node.status}，已开始后不可更换执行者`);
  }
  const prevRoute: WorkerRoute = {
    agent: node.assignment.agent,
    provider: node.assignment.provider,
    model: node.assignment.model,
    effort: node.assignment.effort,
  };
  // If swapped-out item was in fallback list, keep it up front as a fallback; otherwise prepend it
  const filteredFallbacks = node.fallbacks.filter(
    (f) => !(f.agent === prevRoute.agent && f.provider === prevRoute.provider && f.model === prevRoute.model && f.effort === prevRoute.effort),
  );
  const nextAssignment: CandidateAssignment = {
    ...nextRoute,
    pinnedByUser: true,
    rationale: reason,
  };
  return {
    ...node,
    version: node.version + 1,
    assignment: nextAssignment,
    fallbacks: [{ ...prevRoute, why: '被替换前的原定执行者' }, ...filteredFallbacks],
    swappedFromInitial: true,
    swapReason: reason,
  };
}

/** CAS lock at `ready -> active`. Returns updated node or throws VERSION_CONFLICT / INVALID_STATE. */
export function lockNodeForAttempt(
  node: NodeRuntimeState,
  expectedVersion: number,
  attemptId: string,
): NodeRuntimeState {
  if (node.version !== expectedVersion) {
    throw new Error(`VERSION_CONFLICT: 节点 ${node.nodeId} 已被并发修改`);
  }
  if (node.status !== 'ready') {
    throw new Error(`INVALID_STATE: 节点 ${node.nodeId} 当前为 ${node.status}，无法启动`);
  }
  if (node.activeAttemptId !== undefined) {
    throw new Error(`ACTIVE_ATTEMPT_EXISTS: 节点 ${node.nodeId} 已有活动尝试 ${node.activeAttemptId}`);
  }
  return {
    ...node,
    status: 'active',
    version: node.version + 1,
    activeAttemptId: attemptId,
    attemptIds: [...node.attemptIds, attemptId],
    attemptsUsed: node.attemptsUsed + 1,
  };
}

export function transitionRunStatus(run: RunState, to: RunStatus): RunStatus {
  if (!RUN_TRANSITIONS[run.status].includes(to)) {
    throw new Error(`INVALID_RUN_TRANSITION: ${run.runId} cannot move ${run.status} -> ${to}`);
  }
  return to;
}

export function canTransitionAttempt(from: AttemptStatus, to: AttemptStatus): boolean {
  return ATTEMPT_TRANSITIONS[from].includes(to);
}

export function isValidAttemptEnding(outcome: AttemptOutcome): boolean {
  return outcome === 'delivered' || outcome === 'errored' || outcome === 'interrupted' || outcome === 'superseded' || outcome === 'cancelled';
}

/**
 * Liveness invariant (§6.4 / §11.3):
 * Any active run must either:
 * 1) be in a terminal state (`completed` / `failed` / `cancelled`), OR
 * 2) be explicitly waiting on human (`awaiting_approval` / `paused` / `needs_attention` / `awaiting_acceptance`), OR
 * 3) have >= 1 node actively making progress (`ready`, `active`, `verifying`, `merging`, or finite `waiting_quota` timer).
 */
export function checkRunLivenessInvariant(run: RunState): { ok: boolean; reason?: string } {
  if (TERMINAL_RUN_STATUSES.has(run.status)) return { ok: true };
  if (
    run.status === 'drafting' ||
    run.status === 'awaiting_approval' ||
    run.status === 'paused' ||
    run.status === 'needs_attention' ||
    run.status === 'awaiting_acceptance'
  ) {
    return { ok: true };
  }
  const nodeList = Object.values(run.nodes);
  const hasAdvancingNode = nodeList.some(
    (n) =>
      n.status === 'ready' ||
      n.status === 'active' ||
      n.status === 'verifying' ||
      n.status === 'merging' ||
      n.status === 'waiting_quota',
  );
  if (hasAdvancingNode) return { ok: true };

  // Check if finishing or all nodes terminal/skipped
  const allFinished = nodeList.every((n) => n.status === 'succeeded' || n.status === 'skipped');
  if (run.status === 'finishing' || allFinished) return { ok: true };

  return {
    ok: false,
    reason: `Liveness violation: run ${run.runId} is "${run.status}" with no advancing nodes and not waiting on human`,
  };
}
