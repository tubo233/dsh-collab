export type TaskType = 'planning' | 'implementation' | 'frontend' | 'debugging' | 'refactor' | 'testing' | 'review' | 'docs' | 'research' | 'mechanical';
export type NodeKind = 'task' | 'check' | 'human';
export type PermissionProfile = 'read-only' | 'workspace-write' | 'full-auto';
export type QuotaMode = 'wait' | 'fallback' | 'wait-up-to';
export type BillingKind = 'subscription' | 'pay-per-use' | 'unknown';
export type ErrorKind = 'network' | 'rate_limited' | 'quota_exhausted' | 'auth_expired' | 'insufficient_credit' | 'invalid_effort' | 'model_unavailable' | 'context_overflow' | 'crash' | 'stall' | 'task_failure' | 'verification_failed' | 'merge_conflict' | 'unknown';
export type ModelFamily = 'deepseek' | 'openai' | 'anthropic' | 'google' | 'zhipu' | 'moonshot' | 'xai' | 'alibaba' | 'unknown';
export type NodeStatus = 'planned' | 'ready' | 'active' | 'waiting_quota' | 'verifying' | 'merging' | 'waiting_human' | 'blocked' | 'succeeded' | 'failed' | 'cancelled' | 'skipped';
export type AttemptStatus = 'starting' | 'running' | 'awaiting_permission' | 'awaiting_input' | 'paused' | 'ended';
export type AttemptOutcome = 'delivered' | 'errored' | 'interrupted' | 'superseded' | 'cancelled';
export type RunStatus = 'drafting' | 'awaiting_approval' | 'running' | 'paused' | 'needs_attention' | 'finishing' | 'awaiting_acceptance' | 'completed' | 'failed' | 'cancelled';
export interface CommandSpec {
    cmd: string;
    args: string[];
    timeoutSec?: number;
    expectExit?: number;
}
export interface WorkerRoute {
    agent: string;
    provider: string;
    model: string;
    effort: string | null;
}
export interface CandidateAssignment extends WorkerRoute {
    pinnedByUser: boolean;
    rationale: string;
    why?: string;
}
export type AcceptanceItem = {
    kind: 'command';
    cmd: string;
    args: string[];
    timeoutSec?: number;
    expectExit?: number;
} | {
    kind: 'review';
    reviewer: {
        differentFamily?: boolean;
        preferredRoute?: WorkerRoute;
    };
    maxRounds: number;
};
export interface PlanNode {
    id: string;
    kind: NodeKind;
    title: string;
    dependsOn: string[];
    taskType: TaskType;
    brief: string;
    assignment: CandidateAssignment;
    fallbacks: Array<WorkerRoute & {
        why: string;
    }>;
    permission: PermissionProfile;
    writeScope: string[];
    acceptance: AcceptanceItem[];
    humanGate: boolean;
    quotaPolicyOverride?: QuotaPolicy;
}
export interface QuotaPolicy {
    mode: QuotaMode;
    minutes: number;
    stickToFallback: boolean;
}
export interface BudgetSpec {
    maxMinutes: number;
    maxAttemptsPerNode: number;
    maxSpend: number | null;
}
export interface PlanSpec {
    schemaVersion: 1;
    goal: string;
    assumptions: string[];
    openQuestions: string[];
    risks: string[];
    setup: CommandSpec[];
    allowedCommands: CommandSpec[];
    protectedPaths: string[];
    finalChecks: CommandSpec[];
    quotaPolicy: QuotaPolicy;
    budget: BudgetSpec;
    nodes: PlanNode[];
}
export interface AttemptRecord {
    id: string;
    nodeId: string;
    attemptNumber: number;
    route: WorkerRoute;
    status: AttemptStatus;
    outcome?: AttemptOutcome;
    errorKind?: ErrorKind;
    errorMessage?: string;
    isFallback: boolean;
    fallbackReason?: string;
    worktreePath?: string;
    reservedSessionId?: string;
    pid?: number;
    processStartTime?: string;
    startedAt: string;
    endedAt?: string;
    headline?: string;
    usage?: {
        inputTokens: number;
        cachedInputTokens: number;
        outputTokens: number;
        estimatedCostUsd: number;
    };
    verificationResults?: Array<{
        kind: 'command' | 'review';
        passed: boolean;
        exitCode?: number;
        summary: string;
    }>;
    protectedPathDrift?: string[];
    needsReconciliation?: boolean;
}
export interface NodeRuntimeState {
    nodeId: string;
    version: number;
    status: NodeStatus;
    assignment: CandidateAssignment;
    fallbacks: Array<WorkerRoute & {
        why: string;
    }>;
    swappedFromInitial: boolean;
    swapReason?: string;
    attemptIds: string[];
    activeAttemptId?: string;
    attemptsUsed: number;
    hostFeedbackRetriesUsed: number;
    reviewRoundsUsed: number;
    askHostCount: number;
    quotaWaitUntil?: string;
    quotaWaitSource?: string;
    blockedBy?: string[];
    waitingReason?: string;
    candidateCommitOid?: string;
    lastSummary?: string;
    pendingHandoffNotes?: string[];
    sameErrorRetries?: Record<string, number>;
}
export interface RunState {
    schemaVersion: 1;
    runId: string;
    repoCommonDir: string;
    workspacePath: string;
    captainSessionId: string;
    integrationBranch: string;
    integrationTipOid?: string;
    status: RunStatus;
    revision: number;
    planHash?: string;
    approvedByUser: boolean;
    approvedAt?: string;
    paused: boolean;
    plan: PlanSpec;
    nodes: Record<string, NodeRuntimeState>;
    attempts: Record<string, AttemptRecord>;
    breakers?: Record<string, AccountGroupBreakerState>;
    pendingSteers?: Record<string, string[]>;
    pendingNotices?: Record<string, {
        noticeId: string;
        text: string;
        createdAt: string;
    }>;
    lastSeq: number;
    epoch: number;
    createdAt: string;
    updatedAt: string;
    totalEstimatedSpendUsd: number;
    softConstraintWarnings: string[];
}
export type BreakerStatus = 'closed' | 'open' | 'half_open';
export interface AccountGroupBreakerState {
    groupId: string;
    status: BreakerStatus;
    openedAt?: string;
    reason?: ErrorKind;
    recoverAt?: string;
    recoverSource?: 'explicit' | 'parsed' | 'estimated' | 'unknown';
    probeInFlightNodeId?: string;
    probeMinIntervalMs: number;
    consecutiveProbeFailures: number;
    lastProbeAt?: string;
}
export interface ModelCatalogEntry {
    agent: string;
    provider: string;
    model: string;
    displayName: string;
    family: ModelFamily;
    quotaGroup: string;
    billing: BillingKind;
    unitPricePer1MTokensUsd?: number;
    contextWindow?: number;
    availableEfforts: string[];
    suggestedEfforts: string[];
    defaultEffort: string | null;
    credentialReady: boolean;
    verified: boolean;
    isDshNative: boolean;
}
export interface LeaderboardEntry {
    canonicalName: string;
    family: ModelFamily;
    intelligenceIndex?: number;
    codingIndex?: number;
    agenticIndex?: number;
    sweBench?: number;
    terminalBench?: number;
    lcrIndex?: number;
    hallucinationIndex?: number;
    costPerTaskUsd?: number;
    medianTimeSec?: number;
    effortTested?: string;
    source: string;
    fetchedAt: string;
}
export interface LocalBattleRecord {
    agent: string;
    provider: string;
    model: string;
    taskType: TaskType;
    runs: number;
    successes: number;
    totalRetries: number;
    avgDurationMs: number;
    lastUpdatedAt: string;
}
export interface WorkflowSlotSpec {
    id: string;
    taskType: TaskType;
    preference: 'smartest' | 'fastest' | 'cheapest' | 'balanced';
    differentFamilyFrom?: string;
    hintRoute?: WorkerRoute;
}
export interface WorkflowTemplateNode {
    id: string;
    kind: NodeKind;
    title: string;
    dependsOn: string[];
    taskType: TaskType;
    briefMode: 'verbatim' | 'host-fills';
    briefTemplate: string;
    slot?: WorkflowSlotSpec;
    permission: PermissionProfile;
    writeScope: string[];
    acceptance: AcceptanceItem[];
    humanGate: boolean;
}
export interface WorkflowTemplate {
    schemaVersion: 1;
    id: string;
    name: string;
    description: string;
    sourceUrl?: string;
    sourceHash?: string;
    importedAt?: string;
    inputs: Array<{
        key: string;
        label: string;
        required: boolean;
        defaultValue?: string;
    }>;
    setup: CommandSpec[];
    allowedCommands: CommandSpec[];
    protectedPaths: string[];
    finalChecks: CommandSpec[];
    nodes: WorkflowTemplateNode[];
}
