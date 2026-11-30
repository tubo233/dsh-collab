import type { RunState } from '../core/types.js';
export interface CollabStoreSnapshot {
    runs: RunState[];
    selectedRunId: string | null;
    connected: boolean;
    lastUpdatedAt: string | null;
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
