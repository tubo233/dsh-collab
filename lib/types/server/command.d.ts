import type { DshHostContext } from '../types/dsh-host.js';
export declare const COLLAB_COMMAND = "collab";
export declare function parseCollabGoalFromMessages(messages: ReadonlyArray<{
    source?: {
        kind?: string;
    };
    content?: Array<{
        type: string;
        text?: string;
    }>;
}>): string | undefined;
export declare function installCollabCommands(ctx: DshHostContext): void;
