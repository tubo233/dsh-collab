import type { AttemptOutcome, AttemptStatus, NodeRuntimeState, NodeStatus, RunState, RunStatus, WorkerRoute } from './types.js';
export declare const NODE_TRANSITIONS: Record<NodeStatus, readonly NodeStatus[]>;
export declare const ATTEMPT_TRANSITIONS: Record<AttemptStatus, readonly AttemptStatus[]>;
export declare const RUN_TRANSITIONS: Record<RunStatus, readonly RunStatus[]>;
export declare const TERMINAL_NODE_STATUSES: ReadonlySet<NodeStatus>;
export declare const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus>;
export declare function canTransitionNode(from: NodeStatus, to: NodeStatus): boolean;
export declare function transitionNodeStatus(node: NodeRuntimeState, to: NodeStatus): NodeRuntimeState;
/**
 * CAS race between scheduler starting a node (`ready -> active`) and user swapping an unstarted assignment.
 * Only allowed in `planned`, `ready`, or `blocked`, and `expectedVersion` must match.
 */
export declare function swapUnstartedAssignment(node: NodeRuntimeState, expectedVersion: number, nextRoute: WorkerRoute, reason?: string): NodeRuntimeState;
/** CAS lock at `ready -> active`. Returns updated node or throws VERSION_CONFLICT / INVALID_STATE. */
export declare function lockNodeForAttempt(node: NodeRuntimeState, expectedVersion: number, attemptId: string): NodeRuntimeState;
export declare function transitionRunStatus(run: RunState, to: RunStatus): RunStatus;
export declare function canTransitionAttempt(from: AttemptStatus, to: AttemptStatus): boolean;
export declare function isValidAttemptEnding(outcome: AttemptOutcome): boolean;
/**
 * Liveness invariant (§6.4 / §11.3):
 * Any active run must either:
 * 1) be in a terminal state (`completed` / `failed` / `cancelled`), OR
 * 2) be explicitly waiting on human (`awaiting_approval` / `paused` / `needs_attention` / `awaiting_acceptance`), OR
 * 3) have >= 1 node actively making progress (`ready`, `active`, `verifying`, `merging`, or finite `waiting_quota` timer).
 */
export declare function checkRunLivenessInvariant(run: RunState): {
    ok: boolean;
    reason?: string;
};
