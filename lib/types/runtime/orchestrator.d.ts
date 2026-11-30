import type { AttemptRecord, ModelCatalogEntry, NodeRuntimeState, PlanNode, RunState, WorkerRoute } from '../core/types.js';
import type { WorkerDriver, WorkerSession } from '../drivers/types.js';
import type { DomainEvent, RunEventStore } from './event-store.js';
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
    appendAndBroadcast(rec: ManagedRunRecord, type: DomainEvent['type'], payload: Record<string, unknown>, opts?: {
        attemptId?: string;
        operationId?: string;
    }): Promise<DomainEvent>;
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
export declare function ensureGitIntegrationInitialized(orch: OrchestratorContext, rec: ManagedRunRecord): Promise<{
    isGit: boolean;
    tipOid?: string;
}>;
export declare function executeResilientNode(orch: OrchestratorContext, rec: ManagedRunRecord, nodeId: string, lockNodeFn: (node: NodeRuntimeState, expectedVersion: number, attemptId: string) => NodeRuntimeState, kickDriveRun: () => Promise<void>): Promise<void>;
/**
 * Reconciles all 4 crash / hot-reload failure windows after replay before resuming DAG scheduling.
 */
export declare function reconcileRunAfterCrash(orch: OrchestratorContext, rec: ManagedRunRecord, events: readonly DomainEvent[]): Promise<void>;
