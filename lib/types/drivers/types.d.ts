import type { ErrorKind, PermissionProfile, WorkerRoute } from '../core/types.js';
export type NormalizedWorkerEvent = {
    kind: 'message_delta';
    text: string;
} | {
    kind: 'thinking_delta';
    text: string;
} | {
    kind: 'tool_call';
    toolName: string;
    argsSummary?: string;
} | {
    kind: 'tool_result';
    toolName: string;
    ok: boolean;
    summary?: string;
} | {
    kind: 'file_change';
    path: string;
    op: 'add' | 'modify' | 'delete';
} | {
    kind: 'usage';
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    estimatedCostUsd?: number;
} | {
    kind: 'turn_end';
    exitCode: number;
    summary?: string;
} | {
    kind: 'error';
    errorKind: ErrorKind;
    message: string;
};
export interface WorkerSessionSpec {
    attemptId: string;
    runId: string;
    nodeId: string;
    route: WorkerRoute;
    cwd: string;
    permission: PermissionProfile;
    briefPath: string;
    promptText: string;
    env?: Record<string, string>;
    captainSessionId?: string;
    reservedSessionId?: string;
}
export interface WorkerSession {
    readonly sessionId?: string;
    readonly pid?: number;
    readonly processStartTime?: string | null;
    readonly events: AsyncIterable<NormalizedWorkerEvent>;
    steer?(text: string): Promise<{
        delivered: boolean;
        mode: 'queued' | 'steered' | 'unsupported';
    }>;
    interrupt(): Promise<void>;
    dispose(): Promise<void>;
}
export interface WorkerDriver {
    readonly id: string;
    readonly supportsSteer: boolean;
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
