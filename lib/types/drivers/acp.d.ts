import { type ResolvedExecutable } from './process-tree.js';
import type { WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export interface AcpSpawnConfig {
    cmd?: string;
    args?: string[];
}
export declare function resolveAcpExecutable(spec: WorkerSessionSpec, cfg?: AcpSpawnConfig): Promise<{
    exe: ResolvedExecutable;
    args: string[];
}>;
/**
 * Generic stdio JSON-RPC 2.0 Agent Client Protocol (ACP) worker driver.
 * Lifecycle: `initialize` -> `session/new` (confined to spec.cwd) -> `session/prompt`, streaming `session/update`.
 */
export declare class AcpDriver implements WorkerDriver {
    readonly id = "acp";
    readonly supportsSteer = false;
    private readonly cfg?;
    constructor(cfg?: AcpSpawnConfig);
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
