import type { LeaderboardEntry, LocalBattleRecord, TaskType } from '../core/types.js';
export interface LeaderboardStoreData {
    schemaVersion: 1;
    updatedAt: string;
    source: string;
    entries: LeaderboardEntry[];
    aliases: Record<string, string>;
}
export interface BattleRecordsData {
    schemaVersion: 1;
    updatedAt: string;
    records: LocalBattleRecord[];
}
/** Curated baseline (neutral reference values only; live AA snapshots imported or fetched dynamically). */
export declare const CURATED_BASELINE_LEADERBOARD: LeaderboardEntry[];
export declare const DEFAULT_ALIASES: Record<string, string>;
export declare function importLeaderboardSnapshot(rawJson: string): LeaderboardStoreData;
export declare function fetchArtificialAnalysisSnapshot(opts: {
    apiKey: string;
    timeoutMs?: number;
}): Promise<LeaderboardStoreData>;
export declare class LeaderboardManager {
    readonly leaderboardPath: string;
    readonly recordsPath: string;
    constructor(dataDir: string);
    loadLeaderboard(): Promise<LeaderboardStoreData>;
    saveLeaderboard(data: LeaderboardStoreData): Promise<void>;
    loadBattleRecords(): Promise<LocalBattleRecord[]>;
    recordOutcome(outcome: {
        agent: string;
        provider: string;
        model: string;
        taskType: TaskType;
        succeeded: boolean;
        retries: number;
        durationMs: number;
    }): Promise<LocalBattleRecord[]>;
}
