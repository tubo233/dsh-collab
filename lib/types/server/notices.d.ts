import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
export interface PendingNotice {
    noticeId: string;
    runId: string;
    captainSessionId: string;
    text: string;
    createdAt: string;
}
export declare function buildNoticeSource(agent: DshAgent): {
    kind: string;
    [key: string]: unknown;
};
export declare class DurableNoticeRelay {
    private deliveredIds;
    private pendingBySession;
    enqueueOrDeliver(ctx: DshHostContext, notice: Omit<PendingNotice, 'createdAt'>): boolean;
    flushForAgent(ctx: DshHostContext, agent: DshAgent): number;
    hasDelivered(noticeId: string): boolean;
    pendingCount(sessionId?: string): number;
}
