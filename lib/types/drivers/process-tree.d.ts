import { type ChildProcess } from 'node:child_process';
import type { NormalizedWorkerEvent, WorkerSession } from './types.js';
export interface ResolvedExecutable {
    cmd: string;
    baseArgs: string[];
}
/**
 * Resolves a Windows `.cmd` npm shim into `{ cmd: node.exe, baseArgs: [entry.js] }`
 * so child processes always spawn with `shell: false` (avoiding CVE-2024-27980 & injection).
 */
export declare function resolveShimCommand(binPath: string): ResolvedExecutable;
export declare function findExecutableOnPath(names: readonly string[]): Promise<ResolvedExecutable | null>;
export declare function buildMinimalEnv(extra?: Record<string, string>): Record<string, string>;
export interface ManagedProcessHandle {
    child: ChildProcess;
    pid: number;
    startTime: string | null;
    killTree(): Promise<'killed' | 'already_dead' | 'identity_mismatch'>;
    subscribeOutput(handlers: {
        onStdout?: (chunk: Buffer) => void;
        onStderr?: (chunk: Buffer) => void;
        onClose?: (code: number | null) => void;
    }): void;
}
export declare function spawnManagedProcess(executable: ResolvedExecutable, args: readonly string[], opts: {
    cwd: string;
    env?: Record<string, string>;
    stdio?: ['pipe' | 'ignore', 'pipe', 'pipe'];
}): Promise<ManagedProcessHandle>;
/**
 * Runs a managed CLI subprocess whose stdout emits JSON/text lines and converts them
 * into `NormalizedWorkerEvent`s with full process-tree abort cleanup.
 */
export declare function startStreamingCliSession(opts: {
    driverLabel: string;
    executable: ResolvedExecutable;
    args: readonly string[];
    cwd: string;
    env?: Record<string, string>;
    stdinText?: string;
    signal: AbortSignal;
    parseLine: (line: string) => NormalizedWorkerEvent[];
    detectEmptySuccessAsError?: boolean;
}): Promise<WorkerSession>;
