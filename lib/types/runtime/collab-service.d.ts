import { type ScoredCandidate } from '../core/routing.js';
import type { LeaderboardEntry, LocalBattleRecord, ModelCatalogEntry, PlanSpec, RunState, TaskType, WorkerRoute } from '../core/types.js';
import type { WorkerDriver } from '../drivers/types.js';
import { type TranscriptItem } from './event-store.js';
import { PhysicalRepoLockManager } from './repo-lock.js';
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
export declare class CollabService {
    readonly stateDirName: string;
    readonly lockManager: PhysicalRepoLockManager;
    private runs;
    private drivers;
    private catalog;
    private leaderboards;
    private battleRecords;
    private aliases;
    private listeners;
    private noticeCallback?;
    private activeAbortControllers;
    private approvingRuns;
    private disposed;
    constructor(opts?: {
        stateDirName?: string;
        locksRoot?: string;
    });
    registerDriver(driver: WorkerDriver): void;
    getDriver(id: string): WorkerDriver | undefined;
    setCatalog(catalog: ModelCatalogEntry[]): void;
    getCatalog(): ModelCatalogEntry[];
    setLeaderboards(entries: LeaderboardEntry[], aliases?: Record<string, string>): void;
    setBattleRecords(records: LocalBattleRecord[]): void;
    onNotice(cb: NoticeCallback): () => void;
    subscribeStream(listener: StreamListener): () => void;
    private emitStream;
    getCandidates(taskType: TaskType): ScoredCandidate[];
    listRuns(): RunState[];
    getRun(runId: string): RunState | undefined;
    getTranscript(runId: string, attemptId: string, sinceOffset?: number): Promise<TranscriptItem[]>;
    proposePlan(input: {
        workspacePath: string;
        captainSessionId: string;
        plan: PlanSpec;
        runId?: string;
    }): Promise<{
        run: RunState;
        softWarnings: string[];
    }>;
    revisePlan(input: {
        runId: string;
        expectedRevision: number;
        plan: PlanSpec;
    }): Promise<{
        run: RunState;
        softWarnings: string[];
    }>;
    swapNodeAssignment(input: {
        runId: string;
        nodeId: string;
        expectedVersion: number;
        nextRoute: WorkerRoute;
        reason?: string;
    }): Promise<RunState>;
    /** Approve plan with mandatory hash & revision binding (triggered ONLY by user UI/explicit action). */
    approveAndRun(input: {
        runId: string;
        planHash: string;
        expectedRevision: number;
        captainSessionId?: string;
    }): Promise<RunState>;
    private driveRun;
    private executeNode;
    private emitWakeupNotice;
    dispose(): Promise<void>;
}
