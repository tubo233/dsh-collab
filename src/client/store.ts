import type { RunState } from '../core/types.js';

export interface CollabStoreSnapshot {
  runs: RunState[];
  selectedRunId: string | null;
  connected: boolean;
  lastUpdatedAt: string | null;
  transcripts: Record<string, Array<{ offset: number; kind: string; text: string; timestamp: string }>>;
}

let snapshot: CollabStoreSnapshot = {
  runs: [],
  selectedRunId: null,
  connected: false,
  lastUpdatedAt: null,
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

function upsertRun(run: RunState): void {
  const idx = snapshot.runs.findIndex((r) => r.runId === run.runId);
  const runs = idx === -1 ? [run, ...snapshot.runs] : snapshot.runs.map((r, i) => (i === idx ? run : r));
  publish({
    runs,
    selectedRunId: snapshot.selectedRunId ?? run.runId,
    lastUpdatedAt: new Date().toISOString(),
  });
}

async function fetchInitialSnapshot(signal: AbortSignal): Promise<void> {
  const res = await fetch('/api/dsh-collab/state', { cache: 'no-store', signal });
  if (!res.ok) return;
  const data = (await res.json()) as { runs?: RunState[] };
  if (Array.isArray(data.runs)) {
    publish({
      runs: data.runs,
      selectedRunId: snapshot.selectedRunId ?? data.runs[0]?.runId ?? null,
      lastUpdatedAt: new Date().toISOString(),
    });
  }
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
                publish({ runs: payload.runs as RunState[], lastUpdatedAt: new Date().toISOString() });
              } else if (payload.run) {
                upsertRun(payload.run as RunState);
              }
            } else if (currentEvent === 'run') {
              const data = payload.data as { state?: RunState } | undefined;
              if (data?.state) upsertRun(data.state);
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

export async function approveRunAction(input: {
  runId: string;
  planHash: string;
  expectedRevision: number;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/dsh-collab/approve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await res.json()) as { ok?: boolean; error?: string; run?: RunState };
  if (res.ok && body.run) {
    upsertRun(body.run);
    return { ok: true };
  }
  return { ok: false, error: body.error ?? 'Approve failed' };
}
