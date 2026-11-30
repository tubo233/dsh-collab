import type { PermissionProfile } from '../core/types.js';
import { type ResolvedExecutable } from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export declare function resolveCodexExecutable(): Promise<ResolvedExecutable | null>;
export declare function codexSandboxArgs(permission: PermissionProfile): string[];
export declare function buildCodexExecArgs(spec: WorkerSessionSpec, lastMessagePath: string): string[];
export declare function parseCodexJsonlLine(line: string): NormalizedWorkerEvent[];
export declare class CodexDriver implements WorkerDriver {
    readonly id = "codex";
    readonly supportsSteer = false;
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
