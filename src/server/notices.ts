import { createUserMessage } from '@deepseek-ai/dsh-llm';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';

export interface PendingNotice {
  noticeId: string;
  runId: string;
  captainSessionId: string;
  text: string;
  createdAt: string;
}

export function buildNoticeSource(agent: DshAgent): { kind: string; [key: string]: unknown } {
  const version = agent.session?.header?.version;
  if (typeof version === 'number' && Number.isSafeInteger(version) && version >= 3) {
    return { kind: 'dsh-collab' };
  }
  return { kind: 'plugin', plugin: '@tubo233/dsh-collab' };
}

export class DurableNoticeRelay {
  private deliveredIds = new Set<string>();
  private pendingBySession = new Map<string, PendingNotice[]>();

  enqueueOrDeliver(ctx: DshHostContext, notice: Omit<PendingNotice, 'createdAt'>): boolean {
    if (this.deliveredIds.has(notice.noticeId)) return true;

    const captain = ctx.agents.get(notice.captainSessionId);
    if (captain) {
      try {
        captain.steer(
          createUserMessage({
            content: [{ type: 'text', text: notice.text }],
            source: buildNoticeSource(captain),
          }),
        );
        this.deliveredIds.add(notice.noticeId);
        return true;
      } catch (err) {
        ctx.logger.warn(`dsh-collab: steer failed for ${notice.captainSessionId}: ${String(err)}`);
      }
    }

    const list = this.pendingBySession.get(notice.captainSessionId) ?? [];
    if (!list.some((n) => n.noticeId === notice.noticeId)) {
      list.push({ ...notice, createdAt: new Date().toISOString() });
      this.pendingBySession.set(notice.captainSessionId, list);
    }
    return false;
  }

  flushForAgent(ctx: DshHostContext, agent: DshAgent): number {
    const queue = this.pendingBySession.get(agent.id);
    if (!queue || queue.length === 0) return 0;
    let delivered = 0;
    const remaining: PendingNotice[] = [];
    for (const notice of queue) {
      if (this.deliveredIds.has(notice.noticeId)) continue;
      try {
        agent.steer(
          createUserMessage({
            content: [{ type: 'text', text: notice.text }],
            source: buildNoticeSource(agent),
          }),
        );
        this.deliveredIds.add(notice.noticeId);
        delivered += 1;
      } catch {
        remaining.push(notice);
      }
    }
    if (remaining.length > 0) this.pendingBySession.set(agent.id, remaining);
    else this.pendingBySession.delete(agent.id);
    return delivered;
  }

  hasDelivered(noticeId: string): boolean {
    return this.deliveredIds.has(noticeId);
  }

  pendingCount(sessionId?: string): number {
    if (sessionId) return this.pendingBySession.get(sessionId)?.length ?? 0;
    let total = 0;
    for (const list of this.pendingBySession.values()) total += list.length;
    return total;
  }
}
