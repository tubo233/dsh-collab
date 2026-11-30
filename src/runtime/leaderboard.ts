import { request as httpsRequest } from 'node:https';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LeaderboardEntry, LocalBattleRecord, ModelFamily, TaskType } from '../core/types.js';
import { atomicWriteFile } from './event-store.js';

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
export const CURATED_BASELINE_LEADERBOARD: LeaderboardEntry[] = [
  { canonicalName: 'gpt-6.2-astra', family: 'openai', intelligenceIndex: 91, codingIndex: 93, agenticIndex: 92, lcrIndex: 88, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'claude-sonnet-4-5', family: 'anthropic', intelligenceIndex: 89, codingIndex: 91, agenticIndex: 90, lcrIndex: 90, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'deepseek-v4.1-flash', family: 'deepseek', intelligenceIndex: 84, codingIndex: 86, agenticIndex: 83, lcrIndex: 82, costPerTaskUsd: 0.08, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'gemini-3-pro', family: 'google', intelligenceIndex: 88, codingIndex: 87, agenticIndex: 86, lcrIndex: 94, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'glm-5.3', family: 'zhipu', intelligenceIndex: 82, codingIndex: 84, agenticIndex: 80, lcrIndex: 81, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'grok-4', family: 'xai', intelligenceIndex: 86, codingIndex: 85, agenticIndex: 84, lcrIndex: 83, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
  { canonicalName: 'qwen3-coder', family: 'alibaba', intelligenceIndex: 81, codingIndex: 87, agenticIndex: 82, lcrIndex: 80, source: 'curated-baseline', fetchedAt: '2026-11-01T00:00:00Z' },
];

export const DEFAULT_ALIASES: Record<string, string> = {
  'cn:deepseek-v4.1-flash': 'deepseek-v4.1-flash',
  'cn:glm-5.3': 'glm-5.3',
  'global:gpt-6-luna': 'gpt-6.2-astra',
};

export function importLeaderboardSnapshot(rawJson: string): LeaderboardStoreData {
  const parsed = JSON.parse(rawJson) as unknown;
  const now = new Date().toISOString();
  if (Array.isArray(parsed)) {
    const entries = parsed.map((item) => normalizeAaRecord(item as Record<string, unknown>, now));
    return { schemaVersion: 1, updatedAt: now, source: 'imported-array', entries, aliases: { ...DEFAULT_ALIASES } };
  }
  const obj = parsed as Record<string, unknown>;
  const dataArray = Array.isArray(obj.data) ? obj.data : Array.isArray(obj.entries) ? obj.entries : [];
  const entries = dataArray.map((item) => normalizeAaRecord(item as Record<string, unknown>, now));
  const aliases = typeof obj.aliases === 'object' && obj.aliases !== null
    ? { ...DEFAULT_ALIASES, ...(obj.aliases as Record<string, string>) }
    : { ...DEFAULT_ALIASES };
  return {
    schemaVersion: 1,
    updatedAt: now,
    source: typeof obj.source === 'string' ? obj.source : 'imported',
    entries,
    aliases,
  };
}

function normalizeAaRecord(item: Record<string, unknown>, now: string): LeaderboardEntry {
  const evals = (item.evaluations as Record<string, unknown> | undefined) ?? item;
  const canonicalName = String(item.canonicalName ?? item.slug ?? item.name ?? 'unknown');
  const creator = String((item.model_creator as Record<string, unknown> | undefined)?.name ?? item.family ?? '').toLowerCase();
  let family: ModelFamily = 'unknown';
  if (creator.includes('openai')) family = 'openai';
  else if (creator.includes('anthropic')) family = 'anthropic';
  else if (creator.includes('google')) family = 'google';
  else if (creator.includes('deepseek')) family = 'deepseek';
  else if (creator.includes('xai')) family = 'xai';
  else if (creator.includes('alibaba') || creator.includes('qwen')) family = 'alibaba';
  else if (creator.includes('zhipu') || creator.includes('glm')) family = 'zhipu';
  else if (creator.includes('moonshot') || creator.includes('kimi')) family = 'moonshot';

  return {
    canonicalName,
    family,
    intelligenceIndex: numOrUndef(evals.artificial_analysis_intelligence_index ?? evals.intelligenceIndex),
    codingIndex: numOrUndef(evals.artificial_analysis_coding_index ?? evals.codingIndex),
    agenticIndex: numOrUndef(evals.agenticIndex),
    lcrIndex: numOrUndef(evals.lcrIndex),
    hallucinationIndex: numOrUndef(evals.hallucinationIndex),
    costPerTaskUsd: numOrUndef(evals.costPerTaskUsd),
    source: String(item.source ?? 'artificial-analysis'),
    fetchedAt: now,
  };
}

function numOrUndef(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export async function fetchArtificialAnalysisSnapshot(opts: {
  apiKey: string;
  timeoutMs?: number;
}): Promise<LeaderboardStoreData> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const rawJson = await new Promise<string>((resolve, reject) => {
    const req = httpsRequest(
      'https://artificialanalysis.ai/api/v2/data/llms/models',
      {
        method: 'GET',
        headers: {
          'x-api-key': opts.apiKey,
          accept: 'application/json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if ((res.statusCode ?? 500) >= 400) {
          reject(new Error(`AA API returned HTTP ${res.statusCode}`));
          res.resume();
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('AA API timeout')));
    req.end();
  });
  return importLeaderboardSnapshot(rawJson);
}

export class LeaderboardManager {
  readonly leaderboardPath: string;
  readonly recordsPath: string;

  constructor(dataDir: string) {
    this.leaderboardPath = join(dataDir, 'leaderboard.json');
    this.recordsPath = join(dataDir, 'records.json');
  }

  async loadLeaderboard(): Promise<LeaderboardStoreData> {
    const raw = await readFile(this.leaderboardPath, 'utf8').catch(() => '');
    if (raw) {
      try {
        return JSON.parse(raw) as LeaderboardStoreData;
      } catch {
        // fallback to baseline
      }
    }
    return {
      schemaVersion: 1,
      updatedAt: '2026-11-01T00:00:00Z',
      source: 'curated-baseline',
      entries: [...CURATED_BASELINE_LEADERBOARD],
      aliases: { ...DEFAULT_ALIASES },
    };
  }

  async saveLeaderboard(data: LeaderboardStoreData): Promise<void> {
    await atomicWriteFile(this.leaderboardPath, JSON.stringify(data, null, 2));
  }

  async loadBattleRecords(): Promise<LocalBattleRecord[]> {
    const raw = await readFile(this.recordsPath, 'utf8').catch(() => '');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as BattleRecordsData;
      return Array.isArray(parsed.records) ? parsed.records : [];
    } catch {
      return [];
    }
  }

  async recordOutcome(outcome: {
    agent: string;
    provider: string;
    model: string;
    taskType: TaskType;
    succeeded: boolean;
    retries: number;
    durationMs: number;
  }): Promise<LocalBattleRecord[]> {
    const records = await this.loadBattleRecords();
    const existing = records.find(
      (r) =>
        r.agent === outcome.agent &&
        r.provider === outcome.provider &&
        r.model === outcome.model &&
        r.taskType === outcome.taskType,
    );
    const now = new Date().toISOString();
    if (existing) {
      const nextRuns = existing.runs + 1;
      existing.avgDurationMs = Math.round((existing.avgDurationMs * existing.runs + outcome.durationMs) / nextRuns);
      existing.runs = nextRuns;
      if (outcome.succeeded) existing.successes += 1;
      existing.totalRetries += outcome.retries;
      existing.lastUpdatedAt = now;
    } else {
      records.push({
        agent: outcome.agent,
        provider: outcome.provider,
        model: outcome.model,
        taskType: outcome.taskType,
        runs: 1,
        successes: outcome.succeeded ? 1 : 0,
        totalRetries: outcome.retries,
        avgDurationMs: Math.round(outcome.durationMs),
        lastUpdatedAt: now,
      });
    }
    const payload: BattleRecordsData = { schemaVersion: 1, updatedAt: now, records };
    await atomicWriteFile(this.recordsPath, JSON.stringify(payload, null, 2));
    return records;
  }
}
