import type { LeaderboardEntry, LocalBattleRecord, ModelCatalogEntry, ModelFamily, TaskType, WorkerRoute } from './types.js';
export interface RoutingWeights {
    intelligence: number;
    coding: number;
    longContext: number;
    lowHallucination: number;
    speed: number;
    costEfficiency: number;
}
export declare const DEFAULT_ROUTING_POLICY: Record<TaskType, RoutingWeights>;
export declare function inferModelFamily(modelId: string, providerId?: string): ModelFamily;
export declare function normalizeModelAlias(modelId: string): string;
export declare function matchLeaderboardEntry(modelId: string, leaderboards: readonly LeaderboardEntry[], aliases?: Record<string, string>): LeaderboardEntry | undefined;
export interface ScoredCandidate {
    entry: ModelCatalogEntry;
    route: WorkerRoute;
    score: number | null;
    scoreSource: string;
    reasons: string[];
    leaderboard?: LeaderboardEntry;
    battleRecord?: LocalBattleRecord;
}
export declare function rankCandidatesForTask(taskType: TaskType, catalog: readonly ModelCatalogEntry[], leaderboards: readonly LeaderboardEntry[], battleRecords: readonly LocalBattleRecord[], aliases?: Record<string, string>, policy?: Record<TaskType, RoutingWeights>): ScoredCandidate[];
