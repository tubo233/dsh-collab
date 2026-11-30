import type { CommandSpec } from '../core/types.js';
export interface FileChangeRecord {
    path: string;
    oldPath?: string;
    status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked';
}
export declare function detectProtectedPathDrift(changes: readonly FileChangeRecord[], protectedPaths: readonly string[]): string[];
export interface CommandVerificationResult {
    cmd: string;
    args: string[];
    passed: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
    timedOut: boolean;
}
export declare function runVerificationCommand(cwd: string, spec: CommandSpec): Promise<CommandVerificationResult>;
