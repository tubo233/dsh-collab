import { appendFile, mkdir, open, readFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { redactSecrets } from '../core/handoff.js';
import type {
  AccountGroupBreakerState,
  AttemptRecord,
  NodeRuntimeState,
  PlanSpec,
  RunState,
  RunStatus,
} from '../core/types.js';

export type DomainEventType =
  | 'run.created'
  | 'run.plan_revised'
  | 'run.approved'
  | 'run.status_changed'
  | 'run.paused'
  | 'run.resumed'
  | 'run.spend_updated'
  | 'node.status_changed'
  | 'node.assignment_swapped'
  | 'node.locked_for_attempt'
  | 'node.steer_queued'
  | 'attempt.intent_spawn'
  | 'attempt.started'
  | 'attempt.updated'
  | 'attempt.ended'
  | 'breaker.updated'
  | 'git.intent_publish'
  | 'git.published'
  | 'notice.queued'
  | 'notice.delivered';

export interface DomainEvent {
  seq: number;
  schemaVersion: 1;
  timestamp: string;
  epoch: number;
  runId: string;
  attemptId?: string;
  operationId?: string;
  type: DomainEventType;
  payload: Record<string, unknown>;
}

export interface TranscriptItem {
  offset: number;
  timestamp: string;
  attemptId: string;
  kind: 'message_delta' | 'thinking_delta' | 'tool_call' | 'tool_result' | 'file_change' | 'steer' | 'status' | 'error';
  text: string;
  meta?: Record<string, unknown>;
}

let atomicTmpSeq = 0;

export async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${++atomicTmpSeq}.tmp`;
  const fh = await open(tmpPath, 'w');
  try {
    await fh.writeFile(content, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await rename(tmpPath, filePath);
      return;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if ((code === 'EPERM' || code === 'EACCES') && attempt < 4) {
        await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

export function applyDomainEvent(state: RunState | null, ev: DomainEvent): RunState {
  if (ev.type === 'run.created') {
    const initial = ev.payload.initialState as RunState;
    return { ...initial, lastSeq: ev.seq, epoch: ev.epoch, updatedAt: ev.timestamp };
  }
  if (!state) {
    throw new Error(`Cannot apply event "${ev.type}" seq=${ev.seq} without run.created`);
  }
  const next: RunState = {
    ...state,
    lastSeq: ev.seq,
    epoch: ev.epoch,
    updatedAt: ev.timestamp,
  };

  switch (ev.type) {
    case 'run.plan_revised': {
      const plan = ev.payload.plan as PlanSpec;
      const nodes = { ...next.nodes };
      for (const n of plan.nodes) {
        if (!nodes[n.id]) {
          nodes[n.id] = {
            nodeId: n.id,
            version: 1,
            status: 'planned',
            assignment: n.assignment,
            fallbacks: n.fallbacks,
            swappedFromInitial: false,
            attemptIds: [],
            attemptsUsed: 0,
            hostFeedbackRetriesUsed: 0,
            reviewRoundsUsed: 0,
            askHostCount: 0,
          };
        } else {
          nodes[n.id] = {
            ...nodes[n.id]!,
            assignment: n.assignment,
            fallbacks: n.fallbacks,
          };
        }
      }
      return { ...next, plan, nodes, revision: next.revision + 1 };
    }
    case 'run.approved': {
      return {
        ...next,
        approvedByUser: true,
        approvedAt: ev.timestamp,
        planHash: ev.payload.planHash as string,
        status: 'running',
      };
    }
    case 'run.status_changed': {
      return { ...next, status: ev.payload.status as RunStatus };
    }
    case 'run.paused': {
      return { ...next, paused: true, status: 'paused' };
    }
    case 'run.resumed': {
      return { ...next, paused: false, status: 'running' };
    }
    case 'node.status_changed': {
      const nodeId = ev.payload.nodeId as string;
      const patch = ev.payload.nodeState as NodeRuntimeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case 'node.assignment_swapped': {
      const nodeId = ev.payload.nodeId as string;
      const patch = ev.payload.nodeState as NodeRuntimeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case 'node.locked_for_attempt': {
      const nodeId = ev.payload.nodeId as string;
      const patch = ev.payload.nodeState as NodeRuntimeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case 'attempt.started':
    case 'attempt.updated':
    case 'attempt.ended': {
      const attempt = ev.payload.attempt as AttemptRecord;
      const spendDelta = typeof ev.payload.spendDeltaUsd === 'number' ? ev.payload.spendDeltaUsd : 0;
      return {
        ...next,
        attempts: { ...next.attempts, [attempt.id]: attempt },
        totalEstimatedSpendUsd: next.totalEstimatedSpendUsd + spendDelta,
      };
    }
    case 'git.published': {
      return {
        ...next,
        integrationTipOid: ev.payload.candidateOid as string,
      };
    }
    case 'breaker.updated': {
      const groupId = ev.payload.groupId as string;
      const breaker = ev.payload.breaker as AccountGroupBreakerState;
      return {
        ...next,
        breakers: { ...(next.breakers ?? {}), [groupId]: breaker },
      };
    }
    case 'run.spend_updated': {
      const totalEstimatedSpendUsd =
        typeof ev.payload.totalEstimatedSpendUsd === 'number'
          ? ev.payload.totalEstimatedSpendUsd
          : next.totalEstimatedSpendUsd;
      return { ...next, totalEstimatedSpendUsd };
    }
    case 'node.steer_queued': {
      const nodeId = ev.payload.nodeId as string;
      const text = ev.payload.text as string;
      const prevList = next.pendingSteers?.[nodeId] ?? [];
      return {
        ...next,
        pendingSteers: { ...(next.pendingSteers ?? {}), [nodeId]: [...prevList, text] },
      };
    }
    case 'notice.queued': {
      const noticeId = ev.payload.noticeId as string;
      const text = ev.payload.text as string;
      return {
        ...next,
        pendingNotices: {
          ...(next.pendingNotices ?? {}),
          [noticeId]: { noticeId, text, createdAt: ev.timestamp },
        },
      };
    }
    case 'notice.delivered': {
      const noticeId = ev.payload.noticeId as string;
      if (!next.pendingNotices?.[noticeId]) return next;
      const rest = { ...next.pendingNotices };
      delete rest[noticeId];
      return { ...next, pendingNotices: rest };
    }
    case 'attempt.intent_spawn':
    case 'git.intent_publish':
      return next;
  }
}

export class RunEventStore {
  readonly runDir: string;
  readonly eventsPath: string;
  readonly statePath: string;
  readonly transcriptsDir: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private transcriptQueues = new Map<string, Promise<void>>();
  private transcriptOffsets = new Map<string, number>();
  private transcriptBytes = new Map<string, number>();
  private lastSeq = 0;
  private cachedState: RunState | null = null;
  private secrets: string[] = [];

  constructor(runDir: string) {
    this.runDir = runDir;
    this.eventsPath = join(runDir, 'events.jsonl');
    this.statePath = join(runDir, 'state.json');
    this.transcriptsDir = join(runDir, 'transcripts');
  }

  setSecrets(secrets: string[]): void {
    this.secrets = secrets;
  }

  getState(): RunState | null {
    return this.cachedState;
  }

  /** Serialized single-writer append + atomic checkpoint. */
  async append(
    type: DomainEventType,
    payload: Record<string, unknown>,
    opts: { epoch: number; runId: string; attemptId?: string; operationId?: string } ,
  ): Promise<DomainEvent> {
    let emitted!: DomainEvent;
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(this.runDir, { recursive: true });
      const seq = this.lastSeq + 1;
      const rawJson = JSON.stringify({
        seq,
        schemaVersion: 1,
        timestamp: new Date().toISOString(),
        epoch: opts.epoch,
        runId: opts.runId,
        ...(opts.attemptId ? { attemptId: opts.attemptId } : {}),
        ...(opts.operationId ? { operationId: opts.operationId } : {}),
        type,
        payload,
      });
      const safeLine = redactSecrets(rawJson, this.secrets);
      const event = JSON.parse(safeLine) as DomainEvent;
      await appendFile(this.eventsPath, safeLine + '\n', 'utf8');
      this.lastSeq = seq;
      this.cachedState = applyDomainEvent(this.cachedState, event);
      await atomicWriteFile(this.statePath, JSON.stringify(this.cachedState, null, 2));
      emitted = event;
    });
    await this.writeQueue;
    return emitted;
  }

  async appendTranscript(
    attemptId: string,
    item: Omit<TranscriptItem, 'offset' | 'attemptId'>,
    maxBytes = 8 * 1024 * 1024,
  ): Promise<TranscriptItem> {
    let result!: TranscriptItem;
    const prev = this.transcriptQueues.get(attemptId) ?? Promise.resolve();
    const next = prev.then(async () => {
      await mkdir(this.transcriptsDir, { recursive: true });
      const file = join(this.transcriptsDir, `${attemptId}.jsonl`);
      let offset = this.transcriptOffsets.get(attemptId);
      let currentBytes = this.transcriptBytes.get(attemptId);
      if (offset === undefined || currentBytes === undefined) {
        const existing = await readFile(file, 'utf8').catch(() => '');
        offset = existing === '' ? 0 : existing.split('\n').filter((l) => l.length > 0).length;
        currentBytes = existing !== '' ? Buffer.byteLength(existing, 'utf8') : 0;
        this.transcriptBytes.set(attemptId, currentBytes);
      }
      if (currentBytes >= maxBytes) {
        result = { ...item, attemptId, offset };
        return;
      }
      const record: TranscriptItem = {
        ...item,
        attemptId,
        offset,
        text: redactSecrets(item.text, this.secrets),
      };
      const serialized = JSON.stringify(record) + '\n';
      const deltaBytes = Buffer.byteLength(serialized, 'utf8');
      await appendFile(file, serialized, 'utf8');
      this.transcriptOffsets.set(attemptId, offset + 1);
      this.transcriptBytes.set(attemptId, currentBytes + deltaBytes);
      result = record;
    });
    this.transcriptQueues.set(attemptId, next.catch(() => {}));
    await next;
    return result;
  }

  async readTranscript(attemptId: string, sinceOffset = 0): Promise<TranscriptItem[]> {
    const file = join(this.transcriptsDir, `${attemptId}.jsonl`);
    const raw = await readFile(file, 'utf8').catch(() => '');
    if (!raw) return [];
    const items: TranscriptItem[] = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as TranscriptItem;
        if (parsed.offset >= sinceOffset) items.push(parsed);
      } catch {
        // tolerate truncated trailing line only
      }
    }
    return items;
  }

  /**
   * Replays all events from `events.jsonl` and compares against checkpoint `state.json`.
   * Only truncates an incomplete trailing line; mid-file corruption or sequence gaps throw explicitly.
   */
  async loadOrReplay(fromScratch = false): Promise<{
    state: RunState | null;
    events: DomainEvent[];
  }> {
    const rawEvents = await readFile(this.eventsPath, 'utf8').catch(() => '');
    const rawLines = rawEvents === '' ? [] : rawEvents.split('\n');
    const events: DomainEvent[] = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i]!;
      if (line.trim() === '') continue;
      try {
        const parsed = JSON.parse(line) as DomainEvent;
        if (parsed.seq !== events.length + 1) {
          throw new Error(`Event sequence gap at line ${i + 1}: expected ${events.length + 1}, got ${parsed.seq}`);
        }
        events.push(parsed);
      } catch (err) {
        const isLastNonEmpty = rawLines.slice(i + 1).every((l) => l.trim() === '');
        if (isLastNonEmpty && err instanceof SyntaxError) {
          // Safe handling of incomplete trailing line after hard crash
          break;
        }
        throw err;
      }
    }

    if (!fromScratch) {
      const checkpointRaw = await readFile(this.statePath, 'utf8').catch(() => '');
      if (checkpointRaw) {
        const checkpoint = JSON.parse(checkpointRaw) as RunState;
        if (checkpoint.lastSeq > events.length) {
          throw new Error(
            `Checkpoint ahead of events log: checkpoint.lastSeq=${checkpoint.lastSeq} > events=${events.length}`,
          );
        }
        let state: RunState | null = checkpoint;
        for (const ev of events) {
          if (ev.seq > checkpoint.lastSeq) state = applyDomainEvent(state, ev);
        }
        this.cachedState = state;
        this.lastSeq = events.length;
        return { state, events };
      }
    }

    let state: RunState | null = null;
    for (const ev of events) state = applyDomainEvent(state, ev);
    this.cachedState = state;
    this.lastSeq = events.length;
    return { state, events };
  }
}
