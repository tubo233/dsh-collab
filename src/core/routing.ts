import type {
  LeaderboardEntry,
  LocalBattleRecord,
  ModelCatalogEntry,
  ModelFamily,
  TaskType,
  WorkerRoute,
} from './types.js';

export interface RoutingWeights {
  intelligence: number;
  coding: number;
  longContext: number;
  lowHallucination: number;
  speed: number;
  costEfficiency: number;
}

export const DEFAULT_ROUTING_POLICY: Record<TaskType, RoutingWeights> = {
  planning: { intelligence: 0.6, coding: 0.15, longContext: 0.15, lowHallucination: 0.1, speed: 0, costEfficiency: 0 },
  implementation: { intelligence: 0.25, coding: 0.55, longContext: 0.05, lowHallucination: 0.05, speed: 0.05, costEfficiency: 0.05 },
  frontend: { intelligence: 0.2, coding: 0.55, longContext: 0.05, lowHallucination: 0.05, speed: 0.1, costEfficiency: 0.05 },
  debugging: { intelligence: 0.3, coding: 0.55, longContext: 0.05, lowHallucination: 0.1, speed: 0, costEfficiency: 0 },
  refactor: { intelligence: 0.25, coding: 0.5, longContext: 0.15, lowHallucination: 0.05, speed: 0, costEfficiency: 0.05 },
  testing: { intelligence: 0.2, coding: 0.5, longContext: 0.05, lowHallucination: 0.15, speed: 0.05, costEfficiency: 0.05 },
  review: { intelligence: 0.4, coding: 0.25, longContext: 0.1, lowHallucination: 0.25, speed: 0, costEfficiency: 0 },
  docs: { intelligence: 0.35, coding: 0.05, longContext: 0.35, lowHallucination: 0.2, speed: 0.05, costEfficiency: 0 },
  research: { intelligence: 0.4, coding: 0.05, longContext: 0.3, lowHallucination: 0.25, speed: 0, costEfficiency: 0 },
  mechanical: { intelligence: 0.1, coding: 0.15, longContext: 0.05, lowHallucination: 0.1, speed: 0.3, costEfficiency: 0.3 },
};

export function inferModelFamily(modelId: string, providerId = ''): ModelFamily {
  const s = `${providerId} ${modelId}`.toLowerCase();
  if (s.includes('deepseek')) return 'deepseek';
  if (s.includes('claude') || s.includes('sonnet') || s.includes('opus') || s.includes('haiku') || s.includes('fable')) {
    return 'anthropic';
  }
  if (s.includes('gpt') || s.includes('codex') || /\bo[134]\b/.test(s)) return 'openai';
  if (s.includes('gemini') || s.includes('agy')) return 'google';
  if (s.includes('glm')) return 'zhipu';
  if (s.includes('kimi') || s.includes('moonshot')) return 'moonshot';
  if (s.includes('grok')) return 'xai';
  if (s.includes('qwen')) return 'alibaba';
  return 'unknown';
}

export function normalizeModelAlias(modelId: string): string {
  // Strip optional region/route tag like "cn:" or "global:" ONLY for leaderboard fuzzy matching, never for routing
  const colonIdx = modelId.indexOf(':');
  const bare = colonIdx > 0 && colonIdx < 10 ? modelId.slice(colonIdx + 1) : modelId;
  return bare.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function matchLeaderboardEntry(
  modelId: string,
  leaderboards: readonly LeaderboardEntry[],
  aliases: Record<string, string> = {},
): LeaderboardEntry | undefined {
  const explicit = aliases[modelId];
  if (explicit) {
    const exact = leaderboards.find((l) => l.canonicalName.toLowerCase() === explicit.toLowerCase());
    if (exact) return exact;
  }
  const target = normalizeModelAlias(modelId);
  if (target === '') return undefined;
  return leaderboards.find((l) => normalizeModelAlias(l.canonicalName) === target);
}

export interface ScoredCandidate {
  entry: ModelCatalogEntry;
  route: WorkerRoute;
  score: number | null; // null => "暂无榜单数据"
  scoreSource: string;
  reasons: string[];
  leaderboard?: LeaderboardEntry;
  battleRecord?: LocalBattleRecord;
}

export function rankCandidatesForTask(
  taskType: TaskType,
  catalog: readonly ModelCatalogEntry[],
  leaderboards: readonly LeaderboardEntry[],
  battleRecords: readonly LocalBattleRecord[],
  aliases: Record<string, string> = {},
  policy: Record<TaskType, RoutingWeights> = DEFAULT_ROUTING_POLICY,
): ScoredCandidate[] {
  const weights = policy[taskType];
  const ready = catalog.filter((c) => c.credentialReady);

  const scored: ScoredCandidate[] = ready.map((entry) => {
    const lb = matchLeaderboardEntry(entry.model, leaderboards, aliases);
    const battle = battleRecords.find(
      (r) =>
        r.agent === entry.agent &&
        r.provider === entry.provider &&
        r.model === entry.model &&
        r.taskType === taskType,
    );
    const route: WorkerRoute = {
      agent: entry.agent,
      provider: entry.provider,
      model: entry.model,
      effort: entry.defaultEffort,
    };

    if (!lb) {
      const reasons = ['暂无榜单数据（按保守顺序排在有榜单模型之后）'];
      if (battle && battle.runs > 0) {
        reasons.push(`本机战绩：${battle.successes}/${battle.runs} 次通过`);
      }
      return {
        entry,
        route,
        score: null,
        scoreSource: '暂无榜单数据',
        reasons,
        battleRecord: battle,
      };
    }

    const intel = lb.intelligenceIndex ?? 0;
    const coding = lb.codingIndex ?? lb.sweBench ?? lb.terminalBench ?? intel;
    const lcr = lb.lcrIndex ?? intel;
    const lowHallu = lb.hallucinationIndex !== undefined ? Math.max(0, 100 - lb.hallucinationIndex) : intel;
    const speed = lb.medianTimeSec && lb.medianTimeSec > 0 ? Math.min(100, 300 / lb.medianTimeSec) : 50;
    const costEff = lb.costPerTaskUsd && lb.costPerTaskUsd > 0 ? Math.min(100, 10 / lb.costPerTaskUsd) : 50;

    const rawScore =
      intel * weights.intelligence +
      coding * weights.coding +
      lcr * weights.longContext +
      lowHallu * weights.lowHallucination +
      speed * weights.speed +
      costEff * weights.costEfficiency;

    const score = Math.round(rawScore * 10) / 10;
    const reasons: string[] = [
      `综合分 ${score}（来源：${lb.source}，${lb.fetchedAt.slice(0, 10)}）`,
    ];
    if (lb.codingIndex !== undefined) reasons.push(`编码指数 ${lb.codingIndex}`);
    if (lb.intelligenceIndex !== undefined) reasons.push(`智力指数 ${lb.intelligenceIndex}`);
    if (battle && battle.runs > 0) {
      reasons.push(`本机同类战绩：${battle.successes}/${battle.runs} 次通过`);
    }

    return {
      entry,
      route,
      score,
      scoreSource: `${lb.source} (${lb.fetchedAt.slice(0, 10)})`,
      reasons,
      leaderboard: lb,
      battleRecord: battle,
    };
  });

  return scored.sort((a, b) => {
    if (a.score !== null && b.score === null) return -1;
    if (a.score === null && b.score !== null) return 1;
    if (a.score !== null && b.score !== null && a.score !== b.score) return b.score - a.score;
    const aSucc = a.battleRecord?.successes ?? 0;
    const bSucc = b.battleRecord?.successes ?? 0;
    if (aSucc !== bSucc) return bSucc - aSucc;
    return a.entry.displayName.localeCompare(b.entry.displayName);
  });
}
