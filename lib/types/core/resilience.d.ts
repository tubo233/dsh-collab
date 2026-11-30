import type { AccountGroupBreakerState, BudgetSpec, ErrorKind, ModelCatalogEntry, QuotaPolicy, WorkerRoute } from './types.js';
export declare const MAX_QUOTA_WAIT_MS: number;
export declare const DEFAULT_PROBE_MIN_INTERVAL_MS: number;
export declare const MAX_PROBE_INTERVAL_MS: number;
export declare function classifyError(rawText: string, exitCode?: number): ErrorKind;
export declare function canAutoSwitchToRoute(candidate: ModelCatalogEntry | undefined, budget: BudgetSpec, currentSpendUsd: number, conservativeTurnReserveUsd?: number): {
    allowed: boolean;
    reason?: string;
};
export declare function createInitialBreaker(groupId: string): AccountGroupBreakerState;
export declare function openBreaker(breaker: AccountGroupBreakerState, reason: ErrorKind, nowMs: number, recoverAtMs?: number, recoverSource?: AccountGroupBreakerState['recoverSource']): AccountGroupBreakerState;
export declare function canAttemptOnBreaker(breaker: AccountGroupBreakerState, nodeId: string, nowMs: number): {
    allowed: boolean;
    asProbe: boolean;
    nextBreaker: AccountGroupBreakerState;
    waitUntilMs?: number;
};
export declare function closeBreakerOnProbeSuccess(breaker: AccountGroupBreakerState): AccountGroupBreakerState;
export interface FallbackSelectionDecision {
    action: 'wait_quota' | 'switch_fallback' | 'retry_same' | 'retry_new_session_handoff' | 'escalate_host' | 'waiting_human';
    selectedRoute?: WorkerRoute;
    waitUntilMs?: number;
    stripEffort?: boolean;
    reason: string;
}
export declare function decideErrorResponse(input: {
    errorKind: ErrorKind;
    currentRoute: WorkerRoute;
    fallbacks: readonly (WorkerRoute & {
        why: string;
    })[];
    catalog: readonly ModelCatalogEntry[];
    breakers: Record<string, AccountGroupBreakerState>;
    quotaPolicy: QuotaPolicy;
    budget: BudgetSpec;
    currentSpendUsd: number;
    sameErrorRetries: number;
    nowMs: number;
    explicitRecoverMs?: number;
}): FallbackSelectionDecision;
