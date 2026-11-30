import { type ScoredCandidate } from '../core/routing.js';
import type { LeaderboardEntry, LocalBattleRecord, ModelCatalogEntry, PlanSpec, RunState, TaskType, WorkerRoute } from '../core/types.js';
import type { WorkerDriver } from '../drivers/types.js';
import { type TranscriptItem } from './event-store.js';
import { type CrossFamilyReviewRunner, type OrchestratorContext } from './orchestrator.js';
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
    private activeSessions;
    private activeDriveLoops;
    private wakeupTimers;
    private approvingRuns;
    private disposed;
    private secrets;
    private reviewRunner?;
    private quotaWaitScale?;
    private worktreesRoot?;
    private nowFn?;
    private onAttemptCompleted?;
    constructor(opts?: {
        stateDirName?: string;
        locksRoot?: string;
        worktreesRoot?: string;
        now?: () => number;
        reviewRunner?: CrossFamilyReviewRunner;
        quotaWaitScale?: number;
        onAttemptCompleted?: OrchestratorContext['onAttemptCompleted'];
    });
    registerDriver(driver: WorkerDriver): void;
    getDriver(id: string): WorkerDriver | undefined;
    setCatalog(catalog: ModelCatalogEntry[]): void;
    setSecrets(secrets: string[]): void;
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
    private appendAndBroadcast;
    private emitDurableNotice;
    private createOrchestratorContext;
    proposePlan(input: {
        workspacePath: string;
        captainSessionId: string;
        plan: PlanSpec;
        runId?: string;
    }): Promise<{
        run: RunState;
        softWarnings: string[];
    }>;
    /** Recovers a persisted run after host restart / HMR and reconciles all 4 crash windows. */
    recoverRun(input: {
        workspacePath: string;
        runId: string;
        autoResume?: boolean;
    }): Promise<RunState>;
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
    approveAndRun(input: {
        runId: string;
        planHash: string;
        expectedRevision: number;
        captainSessionId?: string;
    }): Promise<RunState>;
    steerNode(runId: string, nodeId: string, text: string): Promise<{
        liveDelivered: boolean;
    }>;
    pauseRun(runId: string): Promise<RunState>;
    resumeRun(runId: string): Promise<RunState>;
    resolveHumanIntervention(input: {
        runId: string;
        nodeId: string;
        action: 'retry' | 'skip' | 'cancel';
        guidance?: string;
        nextRoute?: WorkerRoute;
    }): Promise<RunState>;
    private kickDriveRun;
    private driveRun;
    dispose(): Promise<void>;
}
