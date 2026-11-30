import type { IncomingMessage, ServerResponse } from 'node:http';
import { computePlanFreezeHash } from '../core/schema.js';
import type { WorkerRoute } from '../core/types.js';
import type { CollabService } from '../runtime/collab-service.js';
import { importLeaderboardSnapshot, type LeaderboardManager } from '../runtime/leaderboard.js';
import { importCcSwitchMetadata } from '../runtime/providers-skills.js';
import type { DshHostContext } from '../types/dsh-host.js';

async function readJsonBody(req: IncomingMessage, maxBytes = 1_000_000): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  const parsed = JSON.parse(text) as unknown;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('INVALID_JSON_OBJECT');
  }
  return parsed as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function checkAuth(ctx: DshHostContext, req: IncomingMessage): number | null {
  const gate = ctx.get<DshHostContext['connection']>('connection');
  if (!gate) return 503; // Fail closed when connection authentication fence is missing
  if (typeof gate.admit === 'function') {
    const res = gate.admit(req);
    if (res?.rejection !== undefined) return res.rejection;
    return null;
  }
  if (typeof gate.requestRejection === 'function') {
    const rej = gate.requestRejection(req);
    if (rej !== undefined) return rej;
    return null;
  }
  return 503;
}

export function registerCollabWebRoutes(
  ctx: DshHostContext,
  service: CollabService,
  opts: { leaderboardManager?: LeaderboardManager } = {},
): () => void {
  const webServer =
    ctx.get<DshHostContext['webServer']>('webServer') ??
    ctx.get<DshHostContext['webServer']>('httpServer');
  if (!webServer) return () => {};

  const routeDisposers: Array<() => void> = [];
  const registerAuthed = (
    kind: 'exact' | 'prefix',
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ) => {
    routeDisposers.push(
      webServer.register({
        kind,
        path,
        async handler(req, res) {
          const rej = checkAuth(ctx, req);
          if (rej !== null) {
            sendJson(res, rej, { error: rej === 503 ? 'authentication unavailable' : rej === 401 ? 'unauthorized' : 'forbidden' });
            return;
          }
          await handler(req, res);
        },
      }),
    );
  };

  registerAuthed('exact', '/api/dsh-collab/state', (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const runId = url.searchParams.get('runId');
    if (runId) {
      const run = service.getRun(runId);
      if (!run) return sendJson(res, 404, { error: 'run not found' });
      return sendJson(res, 200, { run, planHash: computePlanFreezeHash(run.plan) });
    }
    const runs = service.listRuns().map((r) => ({
      ...r,
      computedPlanHash: computePlanFreezeHash(r.plan),
    }));
    sendJson(res, 200, { runs, catalog: service.getCatalog() });
  });

  registerAuthed('exact', '/api/dsh-collab/transcript', async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const runId = url.searchParams.get('runId') ?? '';
    const attemptId = url.searchParams.get('attemptId') ?? '';
    const sinceOffset = Number(url.searchParams.get('sinceOffset') ?? '0') || 0;
    const items = await service.getTranscript(runId, attemptId, sinceOffset);
    sendJson(res, 200, { runId, attemptId, items });
  });

  registerAuthed('exact', '/api/dsh-collab/approve', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const run = await service.approveAndRun({
        runId: String(body.runId ?? ''),
        planHash: String(body.planHash ?? ''),
        expectedRevision: Number(body.expectedRevision ?? 0),
        captainSessionId: typeof body.captainSessionId === 'string' ? body.captainSessionId : undefined,
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/swap', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const run = await service.swapNodeAssignment({
        runId: String(body.runId ?? ''),
        nodeId: String(body.nodeId ?? ''),
        expectedVersion: Number(body.expectedVersion ?? 0),
        nextRoute: body.nextRoute as WorkerRoute,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/steer', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const out = await service.steerNode(
        String(body.runId ?? ''),
        String(body.nodeId ?? ''),
        String(body.text ?? ''),
      );
      sendJson(res, 200, { ok: true, ...out });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/pause', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const run = await service.pauseRun(String(body.runId ?? ''));
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/resume', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const run = await service.resumeRun(String(body.runId ?? ''));
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/resolve-human', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const action = body.action === 'skip' || body.action === 'cancel' ? body.action : 'retry';
      const run = await service.resolveHumanIntervention({
        runId: String(body.runId ?? ''),
        nodeId: String(body.nodeId ?? ''),
        action,
        guidance: typeof body.guidance === 'string' ? body.guidance : undefined,
        nextRoute: body.nextRoute as WorkerRoute | undefined,
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/import-leaderboard', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const body = await readJsonBody(req);
      const snapshot = importLeaderboardSnapshot(String(body.rawJson ?? ''));
      if (opts.leaderboardManager) {
        await opts.leaderboardManager.saveLeaderboard(snapshot);
      }
      service.setLeaderboards(snapshot.entries, snapshot.aliases);
      sendJson(res, 200, { ok: true, count: snapshot.entries.length });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/import-cc-switch', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required' });
    try {
      const imported = await importCcSwitchMetadata();
      sendJson(res, 200, { ok: true, count: imported.length, items: imported });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  registerAuthed('exact', '/api/dsh-collab/stream', (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const filterRunId = url.searchParams.get('runId');
    const sinceSeq = Number(url.searchParams.get('sinceSeq') ?? '0') || 0;

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();
    res.write(': ready\n\n');

    // Emit initial snapshot delta if requested
    if (filterRunId) {
      const run = service.getRun(filterRunId);
      if (run && run.lastSeq > sinceSeq) {
        res.write(`event: snapshot\ndata: ${JSON.stringify({ run, throughSeq: run.lastSeq })}\n\n`);
      }
    } else {
      const runs = service.listRuns();
      res.write(`event: snapshot\ndata: ${JSON.stringify({ runs, catalog: service.getCatalog() })}\n\n`);
    }

    const unsub = service.subscribeStream((ev) => {
      if (filterRunId && ev.runId !== filterRunId && ev.runId !== '__catalog__') return;
      res.write(`event: ${ev.channel}\ndata: ${JSON.stringify(ev)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(': heartbeat\n\n');
    }, 15_000);
    heartbeat.unref?.();

    const cleanup = () => {
      clearInterval(heartbeat);
      unsub();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  return () => {
    for (const d of routeDisposers.reverse()) d();
  };
}
