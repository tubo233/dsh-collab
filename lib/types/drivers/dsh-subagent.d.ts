import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
import type { WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';
export interface ActiveDshAttemptMeta {
    attemptId: string;
    nodeId: string;
    realWorktreePath: string;
    readOnly: boolean;
    onCwdFallbackDetected?: (detail: string) => void;
}
/**
 * Verifies inside `agent/pre-step` that the DSH child session has not silently
 * fallen back to the parent repository directory (dsh-working-directory `ensure()` pitfall).
 */
export declare function verifyDshSubagentBoundary(agent: DshAgent, meta: ActiveDshAttemptMeta, getEffectiveCwd?: (agent: DshAgent) => string | undefined): {
    ok: boolean;
    reason?: string;
};
export declare class DshSubagentDriver implements WorkerDriver {
    readonly id = "dsh";
    readonly supportsSteer = true;
    private readonly getCtx;
    private readonly getEffectiveCwd?;
    private readonly activeMeta;
    constructor(getCtx: () => DshHostContext, opts?: {
        getEffectiveCwd?: (agent: DshAgent) => string | undefined;
    });
    /**
     * Installs continuable setup & pre-step boundary guard on childCtx / ctx.
     * Must be registered during plugin mount for cold-resume safety.
     */
    installSetupGuard(ctx: DshHostContext, hostOnlyTools: readonly string[]): () => void;
    start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession>;
}
