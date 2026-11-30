import z from '@deepseek-ai/schemastery';
import { CollabService } from '../runtime/collab-service.js';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
import { installCollabCommands } from './command.js';
import { DurableNoticeRelay } from './notices.js';
import { installCollabSystemPrompt } from './prompt.js';
import { registerCollabTools } from './tools.js';
import { registerCollabWebRoutes } from './web-routes.js';

export const name = 'dsh-collab';
export const inject = ['tools', 'llm', 'subagents', 'systemPrompt', 'agents'];

export const Config = z.object({
  stateDir: z.string().default('.collab'),
  slashCommand: z.boolean().default(true),
  maxConcurrentSteps: z.natural().min(1).default(3),
  defaultQuotaMode: z.union([z.const('wait'), z.const('fallback'), z.const('wait-up-to')]).default('wait-up-to'),
  defaultQuotaMinutes: z.natural().min(1).default(30),
});

export interface CollabPluginConfig {
  stateDir?: string;
  slashCommand?: boolean;
  maxConcurrentSteps?: number;
  defaultQuotaMode?: 'wait' | 'fallback' | 'wait-up-to';
  defaultQuotaMinutes?: number;
}

export function apply(ctx: DshHostContext, config: CollabPluginConfig = {}): void {
  const stateDir = config.stateDir ?? '.collab';
  const service = new CollabService({ stateDirName: stateDir });
  const noticeRelay = new DurableNoticeRelay();
  const workerSessions = new Set<string>();

  const isWorker = (agent?: DshAgent): boolean => {
    if (!agent) return false;
    if (workerSessions.has(agent.id)) return true;
    return false;
  };

  ctx.effect(() => {
    const offNotice = service.onNotice(async (notice) => {
      noticeRelay.enqueueOrDeliver(ctx, notice);
    });
    return () => {
      offNotice();
      void service.dispose();
    };
  }, 'dsh-collab: service lifecycle');

  ctx.effect(() => installCollabSystemPrompt(ctx, isWorker), 'dsh-collab: system prompt');
  ctx.effect(() => registerCollabTools(ctx, service, isWorker), 'dsh-collab: host tools');

  if (config.slashCommand ?? true) {
    installCollabCommands(ctx);
  }

  // Re-flush pending captain wakeup notices when host sessions attach/rehydrate
  ctx.effect(() => {
    const offCreated = ctx.on('agent/created', (payload: { agent?: DshAgent }) => {
      if (payload?.agent) noticeRelay.flushForAgent(ctx, payload.agent);
    });
    for (const agent of ctx.agents.list()) {
      noticeRelay.flushForAgent(ctx, agent);
    }
    return offCreated;
  }, 'dsh-collab: agent notice hydration');

  // Lazy WebServer registration (webless/headless profiles skip cleanly without blocking boot)
  let webMounted = false;
  let disposeWeb: (() => void) | undefined;
  const tryMountWeb = () => {
    if (webMounted) return;
    const hasWeb = ctx.get('webServer') !== undefined || ctx.get('httpServer') !== undefined;
    if (!hasWeb) return;
    webMounted = true;
    disposeWeb = registerCollabWebRoutes(ctx, service);
  };
  tryMountWeb();
  ctx.effect(() => {
    const offService = ctx.on('internal/service', (svcName: string) => {
      if (svcName === 'webServer' || svcName === 'httpServer') tryMountWeb();
    });
    return () => {
      offService();
      disposeWeb?.();
    };
  }, 'dsh-collab: web routes');
}
