import type { PermissionProfile } from '../core/types.js';
import { type ResolvedExecutable } from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export declare function resolveClaudeExecutable(): Promise<ResolvedExecutable | null>;
export declare function claudePermissionArgs(permission: PermissionProfile): string[];
export declare function buildClaudeArgs(spec: WorkerSessionSpec): string[];
export declare function parseClaudeStreamLine(line: string): NormalizedWorkerEvent[];
export declare class ClaudeDriver implements WorkerDriver {
    readonly id = "claude";
    readonly supportsSteer = false;
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
