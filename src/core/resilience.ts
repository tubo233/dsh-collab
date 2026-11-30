import type {
  AccountGroupBreakerState,
  BudgetSpec,
  ErrorKind,
  ModelCatalogEntry,
  QuotaPolicy,
  WorkerRoute,
} from './types.js';

export const MAX_QUOTA_WAIT_MS = 6 * 60 * 60 * 1000; // 6 hours hard cap
export const DEFAULT_PROBE_MIN_INTERVAL_MS = 30 * 60 * 1000; // 30m
export const MAX_PROBE_INTERVAL_MS = 2 * 60 * 60 * 1000; // 2h

export function classifyError(rawText: string, exitCode?: number): ErrorKind {
  const s = rawText.toLowerCase();
  if (s.includes('context_length_exceeded') || s.includes('context window') || s.includes('maximum context length')) {
    return 'context_overflow';
  }
  if (s.includes('insufficient_credit') || s.includes('credit balance is too low') || s.includes('usage balance exhausted') || /\b402\b/.test(s)) {
    return 'insufficient_credit';
  }
  if (s.includes('invalid_effort') || (s.includes('reasoning_effort') && (s.includes('unsupported') || s.includes('invalid')))) {
    return 'invalid_effort';
  }
  if (s.includes('model_not_found') || s.includes('unknown model') || s.includes('model unavailable')) {
    return 'model_unavailable';
  }
  if (s.includes('401 unauthorized') || s.includes('not logged in') || s.includes('invalid api key') || s.includes('please run /login') || s.includes('authentication required')) {
    return 'auth_expired';
  }
  if (s.includes('quota exceeded') || s.includes('insufficient_quota') || s.includes('usage limit reached') || s.includes('individual quota reached')) {
    return 'quota_exhausted';
  }
  if (s.includes('429 too many') || s.includes('rate limit') || s.includes('overloaded_error')) {
    return 'rate_limited';
  }
  if (s.includes('econnreset') || s.includes('etimedout') || s.includes('enotfound') || s.includes('network error') || s.includes('socket hang up')) {
    return 'network';
  }
  if (s.includes('merge conflict') || s.includes('conflict (')) {
    return 'merge_conflict';
  }
  if (s.includes('stall') || s.includes('watchdog')) {
    return 'stall';
  }
  if (exitCode !== undefined && exitCode !== 0 && (s.includes('sigkill') || s.includes('sigterm') || s.includes('segfault'))) {
    return 'crash';
  }
  return 'unknown';
}

export function canAutoSwitchToRoute(
  candidate: ModelCatalogEntry | undefined,
  budget: BudgetSpec,
  currentSpendUsd: number,
  conservativeTurnReserveUsd = 0.5,
): { allowed: boolean; reason?: string } {
  if (!candidate) return { allowed: false, reason: '候选模型不在本机目录中' };
  if (!candidate.credentialReady) return { allowed: false, reason: '候选模型凭证未配置就绪' };

  const isMetered = candidate.billing === 'pay-per-use' || candidate.billing === 'unknown';
  if (isMetered && budget.maxSpend === null) {
    return { allowed: false, reason: '未设置花费上限，禁止自动切换到按量/未知计费模型' };
  }
  if (isMetered && budget.maxSpend !== null) {
    if (currentSpendUsd + conservativeTurnReserveUsd > budget.maxSpend) {
      return {
        allowed: false,
        reason: `预计花费将超出预算上限（已用 $${currentSpendUsd.toFixed(2)} + 预留 $${conservativeTurnReserveUsd.toFixed(2)} > $${budget.maxSpend.toFixed(2)}）`,
      };
    }
  }
  return { allowed: true };
}

export function createInitialBreaker(groupId: string): AccountGroupBreakerState {
  return {
    groupId,
    status: 'closed',
    probeMinIntervalMs: DEFAULT_PROBE_MIN_INTERVAL_MS,
    consecutiveProbeFailures: 0,
  };
}

export function openBreaker(
  breaker: AccountGroupBreakerState,
  reason: ErrorKind,
  nowMs: number,
  recoverAtMs?: number,
  recoverSource: AccountGroupBreakerState['recoverSource'] = 'unknown',
): AccountGroupBreakerState {
  const isProbeFailure = breaker.status === 'half_open';
  const failures = isProbeFailure ? breaker.consecutiveProbeFailures + 1 : 0;
  const nextInterval = isProbeFailure
    ? Math.min(MAX_PROBE_INTERVAL_MS, breaker.probeMinIntervalMs * 2)
    : DEFAULT_PROBE_MIN_INTERVAL_MS;

  return {
    ...breaker,
    status: 'open',
    openedAt: new Date(nowMs).toISOString(),
    reason,
    recoverAt: recoverAtMs !== undefined ? new Date(recoverAtMs).toISOString() : breaker.recoverAt,
    recoverSource,
    probeInFlightNodeId: undefined,
    probeMinIntervalMs: nextInterval,
    consecutiveProbeFailures: failures,
  };
}

export function canAttemptOnBreaker(
  breaker: AccountGroupBreakerState,
  nodeId: string,
  nowMs: number,
): { allowed: boolean; asProbe: boolean; nextBreaker: AccountGroupBreakerState; waitUntilMs?: number } {
  if (breaker.status === 'closed') {
    return { allowed: true, asProbe: false, nextBreaker: breaker };
  }
  if (breaker.status === 'half_open') {
    // Single-flight probe rule: only the designated probe node runs
    if (breaker.probeInFlightNodeId === nodeId) {
      return { allowed: true, asProbe: true, nextBreaker: breaker };
    }
    return { allowed: false, asProbe: false, nextBreaker: breaker };
  }
  // status === 'open'
  const recoverMs = breaker.recoverAt ? Date.parse(breaker.recoverAt) : undefined;
  const lastProbeMs = breaker.lastProbeAt ? Date.parse(breaker.lastProbeAt) : breaker.openedAt ? Date.parse(breaker.openedAt) : 0;
  const intervalReady = nowMs - lastProbeMs >= breaker.probeMinIntervalMs;
  const recoverReady = recoverMs === undefined || nowMs >= recoverMs;

  if (recoverReady && intervalReady) {
    return {
      allowed: true,
      asProbe: true,
      nextBreaker: {
        ...breaker,
        status: 'half_open',
        probeInFlightNodeId: nodeId,
        lastProbeAt: new Date(nowMs).toISOString(),
      },
    };
  }
  const waitUntilMs = Math.max(recoverMs ?? nowMs + breaker.probeMinIntervalMs, lastProbeMs + breaker.probeMinIntervalMs);
  return { allowed: false, asProbe: false, nextBreaker: breaker, waitUntilMs };
}

export function closeBreakerOnProbeSuccess(breaker: AccountGroupBreakerState): AccountGroupBreakerState {
  return {
    ...breaker,
    status: 'closed',
    openedAt: undefined,
    reason: undefined,
    recoverAt: undefined,
    recoverSource: undefined,
    probeInFlightNodeId: undefined,
    probeMinIntervalMs: DEFAULT_PROBE_MIN_INTERVAL_MS,
    consecutiveProbeFailures: 0,
  };
}

export interface FallbackSelectionDecision {
  action: 'wait_quota' | 'switch_fallback' | 'retry_same' | 'retry_new_session_handoff' | 'escalate_host' | 'waiting_human';
  selectedRoute?: WorkerRoute;
  waitUntilMs?: number;
  stripEffort?: boolean;
  reason: string;
}

export function decideErrorResponse(input: {
  errorKind: ErrorKind;
  currentRoute: WorkerRoute;
  fallbacks: readonly (WorkerRoute & { why: string })[];
  catalog: readonly ModelCatalogEntry[];
  breakers: Record<string, AccountGroupBreakerState>;
  quotaPolicy: QuotaPolicy;
  budget: BudgetSpec;
  currentSpendUsd: number;
  sameErrorRetries: number;
  nowMs: number;
  explicitRecoverMs?: number;
}): FallbackSelectionDecision {
  const { errorKind, currentRoute, fallbacks, catalog, breakers, quotaPolicy, budget, currentSpendUsd, sameErrorRetries, nowMs, explicitRecoverMs } = input;

  if (errorKind === 'network' || errorKind === 'rate_limited') {
    if (sameErrorRetries < 5) {
      return { action: 'retry_same', reason: `瞬态错误（${errorKind}），按指数退避原会话续接` };
    }
  }
  if (errorKind === 'invalid_effort' && currentRoute.effort !== null) {
    return {
      action: 'retry_same',
      stripEffort: true,
      reason: `思考深度参数 "${currentRoute.effort}" 被拒绝，已自动移除并重试`,
    };
  }
  if (errorKind === 'context_overflow') {
    if (sameErrorRetries === 0) {
      return {
        action: 'retry_new_session_handoff',
        selectedRoute: currentRoute,
        reason: '上下文窗口溢出，禁止续接旧会话，使用接手包新开会话继续',
      };
    }
  }
  if (errorKind === 'task_failure' || errorKind === 'verification_failed' || errorKind === 'merge_conflict' || errorKind === 'unknown') {
    return { action: 'escalate_host', reason: `逻辑或验收类异常（${errorKind}），交主持人会诊` };
  }

  // Quota wait check before falling back (for quota_exhausted only)
  if (errorKind === 'quota_exhausted' && quotaPolicy.mode !== 'fallback') {
    const estimatedRecoverMs = explicitRecoverMs ?? nowMs + 5 * 60 * 60 * 1000 + 60_000;
    const rawWaitMs = Math.max(60_000, estimatedRecoverMs - nowMs);
    const maxAllowedMs = quotaPolicy.mode === 'wait'
      ? MAX_QUOTA_WAIT_MS
      : Math.min(quotaPolicy.minutes * 60_000, MAX_QUOTA_WAIT_MS);
    if (rawWaitMs <= maxAllowedMs) {
      return {
        action: 'wait_quota',
        waitUntilMs: nowMs + rawWaitMs,
        reason: `额度暂尽，按策略等待至恢复（${Math.round(rawWaitMs / 60_000)} 分钟内，不消耗尝试次数）`,
      };
    }
  }

  // Select first eligible fallback (respecting quotaGroup breaker & model_unavailable filter & maxSpend)
  const currentEntry = catalog.find(
    (c) => c.agent === currentRoute.agent && c.provider === currentRoute.provider && c.model === currentRoute.model,
  );
  for (const fb of fallbacks) {
    const fbEntry = catalog.find(
      (c) => c.agent === fb.agent && c.provider === fb.provider && c.model === fb.model,
    );
    if (!fbEntry) continue;
    if (errorKind === 'model_unavailable' && fb.model === currentRoute.model && fb.provider === currentRoute.provider) {
      continue;
    }
    if ((errorKind === 'quota_exhausted' || errorKind === 'auth_expired' || errorKind === 'insufficient_credit')) {
      if (currentEntry && fbEntry.quotaGroup === currentEntry.quotaGroup) continue;
      const br = breakers[fbEntry.quotaGroup];
      if (br && br.status === 'open') continue;
    }
    const spendCheck = canAutoSwitchToRoute(fbEntry, budget, currentSpendUsd);
    if (!spendCheck.allowed) continue;

    return {
      action: 'switch_fallback',
      selectedRoute: { agent: fb.agent, provider: fb.provider, model: fb.model, effort: fb.effort },
      reason: `因 ${errorKind} 自动切换至备选 ${fb.agent}:${fb.provider}/${fb.model}`,
    };
  }

  return {
    action: 'waiting_human',
    reason: `因 ${errorKind} 无法继续且无可用备选方案，转交人工处理`,
  };
}
