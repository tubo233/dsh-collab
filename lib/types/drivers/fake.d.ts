import type { ErrorKind } from '../core/types.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export interface FakeBehavior {
    delayMs?: number;
    events?: NormalizedWorkerEvent[];
    failWith?: {
        errorKind: ErrorKind;
        message: string;
    };
    writeHandoff?: (spec: WorkerSessionSpec) => Promise<void> | void;
    exitCode?: number;
}
export type FakeBehaviorResolver = (spec: WorkerSessionSpec) => FakeBehavior | undefined;
export declare class FakeWorkerDriver implements WorkerDriver {
    readonly id = "fake";
    readonly supportsSteer = true;
    readonly startCalls: WorkerSessionSpec[];
    private behaviors;
    private resolver?;
    constructor(resolver?: FakeBehaviorResolver);
    private defaultBehavior;
    enqueueBehavior(nodeId: string, behavior: FakeBehavior): void;
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
