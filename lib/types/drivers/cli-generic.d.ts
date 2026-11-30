import { type ResolvedExecutable } from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export type GenericCliKind = 'grok' | 'agy' | 'qwen' | 'opencode' | 'gemini' | 'pi';
export interface GenericCliProfile {
    id: GenericCliKind;
    binaryNames: string[];
    envVar: string;
    detectEmptyExitZero?: boolean;
    buildArgs: (spec: WorkerSessionSpec) => string[];
    parseLine: (line: string) => NormalizedWorkerEvent[];
}
export declare function parseGenericStreamJsonLine(line: string): NormalizedWorkerEvent[];
export declare const GENERIC_CLI_PROFILES: Record<GenericCliKind, GenericCliProfile>;
export declare function resolveGenericCliExecutable(kind: GenericCliKind): Promise<ResolvedExecutable | null>;
export declare class GenericCliDriver implements WorkerDriver {
    readonly id: GenericCliKind;
    readonly supportsSteer = false;
    constructor(kind: GenericCliKind);
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
export declare function createGenericCliDrivers(): GenericCliDriver[];
