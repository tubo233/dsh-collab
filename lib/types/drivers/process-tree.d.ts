import { type ChildProcess } from 'node:child_process';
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
}
export declare function spawnManagedProcess(executable: ResolvedExecutable, args: readonly string[], opts: {
    cwd: string;
    env?: Record<string, string>;
    stdio?: ['pipe' | 'ignore', 'pipe', 'pipe'];
}): Promise<ManagedProcessHandle>;
