import type { ModelCatalogEntry } from '../core/types.js';
import type { DshHostContext } from '../types/dsh-host.js';
export interface DiscoveredCliInfo {
    agent: string;
    executable: string;
    found: boolean;
    version?: string;
    supportsAcp?: boolean;
    note?: string;
}
export interface ScanEnvironmentResult {
    catalog: ModelCatalogEntry[];
    clis: DiscoveredCliInfo[];
    scannedAt: string;
}
export declare function resolveLocalBinary(names: readonly string[]): string | undefined;
/**
 * Safely enumerates DSH configured providers/models (secret-free via `ctx.llm` + `ctx.credentials.describe`)
 * and local CLIs (`--version` probe with stripped env, zero secret file reads).
 */
export declare function scanEnvironmentCatalog(ctx?: DshHostContext, opts?: {
    probeClis?: boolean;
    cwd?: string;
}): Promise<ScanEnvironmentResult>;
/** Subscribes to DSH's 5 provider/model/credential hot-reload events with debounced refresh. */
export declare function watchCatalogHotReload(ctx: DshHostContext, onRefresh: () => Promise<void> | void, debounceMs?: number): () => void;
