import type { ModelCatalogEntry, RunState, WorkerRoute } from '../core/types.js';

export interface CollabStoreSnapshot {
  runs: RunState[];
  catalog: ModelCatalogEntry[];
  selectedRunId: string | null;
  connected: boolean;
  lastUpdatedAt: string | null;
  lastTicker: string | null;
  transcripts: Record<string, Array<{ offset: number; kind: string; text: string; timestamp: string }>>;
}

let snapshot: CollabStoreSnapshot = {
  runs: [],
  catalog: [],
  selectedRunId: null,
  connected: false,
  lastUpdatedAt: null,
  lastTicker: null,
  transcripts: {},
};

const listeners = new Set<() => void>();
let activeAbort: AbortController | null = null;
let subscriberCount = 0;

function publish(next: Partial<CollabStoreSnapshot>): void {
  snapshot = { ...snapshot, ...next };
  for (const l of listeners) l();
}

export function getCollabSnapshot(): CollabStoreSnapshot {
  return snapshot;
}

export function selectRun(runId: string | null): void {
  publish({ selectedRunId: runId });
}

function upsertRun(run: RunState, ticker?: string): void {
  const idx = snapshot.runs.findIndex((r) => r.runId === run.runId);
  const runs = idx === -1 ? [run, ...snapshot.runs] : snapshot.runs.map((r, i) => (i === idx ? run : r));
  publish({
    runs,
    selectedRunId: snapshot.selectedRunId ?? run.runId,
    lastUpdatedAt: new Date().toISOString(),
    ...(ticker ? { lastTicker: ticker } : {}),
  });
}

async function fetchInitialSnapshot(signal: AbortSignal): Promise<void> {
  const res = await fetch('/api/dsh-collab/state', { cache: 'no-store', signal });
  if (!res.ok) return;
  const data = (await res.json()) as { runs?: RunState[]; catalog?: ModelCatalogEntry[] };
  publish({
    runs: Array.isArray(data.runs) ? data.runs : snapshot.runs,
    catalog: Array.isArray(data.catalog) ? data.catalog : snapshot.catalog,
    selectedRunId: snapshot.selectedRunId ?? data.runs?.[0]?.runId ?? null,
    lastUpdatedAt: new Date().toISOString(),
  });
}

async function startStreamLoop(): Promise<void> {
  if (activeAbort) return;
  const controller = new AbortController();
  activeAbort = controller;

  while (!controller.signal.aborted) {
    try {
      await fetchInitialSnapshot(controller.signal);
      const maxSeq = snapshot.runs.reduce((m, r) => Math.max(m, r.lastSeq), 0);
      const res = await fetch(`/api/dsh-collab/stream?sinceSeq=${maxSeq}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error('stream unavailable');

      publish({ connected: true });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let currentEvent = 'message';

      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const payload = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
            if (currentEvent === 'snapshot') {
              if (Array.isArray(payload.runs)) {
                publish({
                  runs: payload.runs as RunState[],
                  catalog: Array.isArray(payload.catalog) ? (payload.catalog as ModelCatalogEntry[]) : snapshot.catalog,
                  lastUpdatedAt: new Date().toISOString(),
                });
              } else if (payload.run) {
                upsertRun(payload.run as RunState);
              }
            } else if (currentEvent === 'run') {
              const data = payload.data as { type?: string; state?: RunState; catalog?: ModelCatalogEntry[] } | undefined;
              if (data?.type === 'catalog.updated' && Array.isArray(data.catalog)) {
                publish({ catalog: data.catalog, lastTicker: '已刷新可用模型与工具目录' });
              } else if (data?.state) {
                upsertRun(data.state, data.type ? `状态更新：${data.type}` : undefined);
              }
            } else if (currentEvent === 'transcript') {
              const attemptId = String(payload.attemptId ?? '');
              const item = payload.data as { offset: number; kind: string; text: string; timestamp: string };
              if (attemptId && item) {
                const prev = snapshot.transcripts[attemptId] ?? [];
                if (!prev.some((x) => x.offset === item.offset)) {
                  publish({
                    transcripts: { ...snapshot.transcripts, [attemptId]: [...prev, item] },
                  });
                }
              }
            }
          }
        }
      }
    } catch {
      if (controller.signal.aborted) break;
      publish({ connected: false });
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

export function subscribeCollabStore(listener: () => void): () => void {
  listeners.add(listener);
  subscriberCount += 1;
  if (subscriberCount === 1) {
    void startStreamLoop();
  }
  return () => {
    listeners.delete(listener);
    subscriberCount -= 1;
    if (subscriberCount <= 0 && activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
  };
}

async function postJsonAction(url: string, body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; run?: RunState }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const parsed = (await res.json()) as { ok?: boolean; error?: string; run?: RunState };
  if (res.ok && parsed.run) {
    upsertRun(parsed.run);
  }
  return { ok: Boolean(res.ok && parsed.ok), error: parsed.error, run: parsed.run };
}

export function approveRunAction(input: {
  runId: string;
  planHash: string;
  expectedRevision: number;
}): Promise<{ ok: boolean; error?: string }> {
  return postJsonAction('/api/dsh-collab/approve', input);
}

export function swapAssignmentAction(input: {
  runId: string;
  nodeId: string;
  expectedVersion: number;
  nextRoute: WorkerRoute;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  return postJsonAction('/api/dsh-collab/swap', input);
}

export async function steerNodeAction(input: {
  runId: string;
  nodeId: string;
  text: string;
}): Promise<{ ok: boolean; liveDelivered?: boolean; error?: string }> {
  const res = await fetch('/api/dsh-collab/steer', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await res.json()) as { ok?: boolean; liveDelivered?: boolean; error?: string };
  return { ok: Boolean(res.ok && body.ok), liveDelivered: body.liveDelivered, error: body.error };
}

export function pauseRunAction(runId: string): Promise<{ ok: boolean; error?: string }> {
  return postJsonAction('/api/dsh-collab/pause', { runId });
}

export function resumeRunAction(runId: string): Promise<{ ok: boolean; error?: string }> {
  return postJsonAction('/api/dsh-collab/resume', { runId });
}

export function resolveHumanAction(input: {
  runId: string;
  nodeId: string;
  action: 'retry' | 'skip' | 'cancel';
  guidance?: string;
  nextRoute?: WorkerRoute;
}): Promise<{ ok: boolean; error?: string }> {
  return postJsonAction('/api/dsh-collab/resolve-human', input);
}

export async function importLeaderboardAction(rawJson: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  const res = await fetch('/api/dsh-collab/import-leaderboard', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rawJson }),
  });
  const body = (await res.json()) as { ok?: boolean; count?: number; error?: string };
  return { ok: Boolean(res.ok && body.ok), count: body.count, error: body.error };
}

export async function importCcSwitchAction(): Promise<{ ok: boolean; count?: number; error?: string }> {
  const res = await fetch('/api/dsh-collab/import-cc-switch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  const body = (await res.json()) as { ok?: boolean; count?: number; error?: string };
  return { ok: Boolean(res.ok && body.ok), count: body.count, error: body.error };
}
