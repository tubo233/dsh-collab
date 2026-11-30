import type { DshHostContext } from '../types/dsh-host.js';
export declare const name = "dsh-collab";
export declare const inject: string[];
export declare const Config: import("@deepseek-ai/schemastery").SchemaNode;
export interface CollabPluginConfig {
    stateDir?: string;
    slashCommand?: boolean;
    maxConcurrentSteps?: number;
    defaultQuotaMode?: 'wait' | 'fallback' | 'wait-up-to';
    defaultQuotaMinutes?: number;
}
export declare function apply(ctx: DshHostContext, config?: CollabPluginConfig): void;
