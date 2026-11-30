import type { RunState } from '../core/types.js';
export type DomainEventType = 'run.created' | 'run.plan_revised' | 'run.approved' | 'run.status_changed' | 'run.paused' | 'run.resumed' | 'run.spend_updated' | 'node.status_changed' | 'node.assignment_swapped' | 'node.locked_for_attempt' | 'node.steer_queued' | 'attempt.intent_spawn' | 'attempt.started' | 'attempt.updated' | 'attempt.ended' | 'breaker.updated' | 'git.intent_publish' | 'git.published' | 'notice.queued' | 'notice.delivered';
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
export declare function atomicWriteFile(filePath: string, content: string): Promise<void>;
export declare function applyDomainEvent(state: RunState | null, ev: DomainEvent): RunState;
export declare class RunEventStore {
    readonly runDir: string;
    readonly eventsPath: string;
    readonly statePath: string;
    readonly transcriptsDir: string;
    private writeQueue;
    private transcriptQueues;
    private transcriptOffsets;
    private transcriptBytes;
    private lastSeq;
    private cachedState;
    private secrets;
    constructor(runDir: string);
    setSecrets(secrets: string[]): void;
    getState(): RunState | null;
    /** Serialized single-writer append + atomic checkpoint. */
    append(type: DomainEventType, payload: Record<string, unknown>, opts: {
        epoch: number;
        runId: string;
        attemptId?: string;
        operationId?: string;
    }): Promise<DomainEvent>;
    appendTranscript(attemptId: string, item: Omit<TranscriptItem, 'offset' | 'attemptId'>, maxBytes?: number): Promise<TranscriptItem>;
    readTranscript(attemptId: string, sinceOffset?: number): Promise<TranscriptItem[]>;
    /**
     * Replays all events from `events.jsonl` and compares against checkpoint `state.json`.
     * Only truncates an incomplete trailing line; mid-file corruption or sequence gaps throw explicitly.
     */
    loadOrReplay(fromScratch?: boolean): Promise<{
        state: RunState | null;
        events: DomainEvent[];
    }>;
}
