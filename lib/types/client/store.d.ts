import type { ModelCatalogEntry, RunState, WorkerRoute } from '../core/types.js';
export interface CollabStoreSnapshot {
    runs: RunState[];
    catalog: ModelCatalogEntry[];
    selectedRunId: string | null;
    connected: boolean;
    lastUpdatedAt: string | null;
    lastTicker: string | null;
    transcripts: Record<string, Array<{
        offset: number;
        kind: string;
        text: string;
        timestamp: string;
    }>>;
}
export declare function getCollabSnapshot(): CollabStoreSnapshot;
export declare function selectRun(runId: string | null): void;
export declare function subscribeCollabStore(listener: () => void): () => void;
export declare function approveRunAction(input: {
    runId: string;
    planHash: string;
    expectedRevision: number;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
export declare function swapAssignmentAction(input: {
    runId: string;
    nodeId: string;
    expectedVersion: number;
    nextRoute: WorkerRoute;
    reason?: string;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
export declare function steerNodeAction(input: {
    runId: string;
    nodeId: string;
    text: string;
}): Promise<{
    ok: boolean;
    liveDelivered?: boolean;
    error?: string;
}>;
export declare function pauseRunAction(runId: string): Promise<{
    ok: boolean;
    error?: string;
}>;
export declare function resumeRunAction(runId: string): Promise<{
    ok: boolean;
    error?: string;
}>;
export declare function resolveHumanAction(input: {
    runId: string;
    nodeId: string;
    action: 'retry' | 'skip' | 'cancel';
    guidance?: string;
    nextRoute?: WorkerRoute;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
export declare function importLeaderboardAction(rawJson: string): Promise<{
    ok: boolean;
    count?: number;
    error?: string;
}>;
export declare function importCcSwitchAction(): Promise<{
    ok: boolean;
    count?: number;
    error?: string;
}>;
