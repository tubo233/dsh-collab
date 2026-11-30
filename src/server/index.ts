import { homedir } from 'node:os';
import { join } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { AcpDriver } from '../drivers/acp.js';
import { ClaudeDriver } from '../drivers/claude.js';
import { createGenericCliDrivers } from '../drivers/cli-generic.js';
import { CodexDriver } from '../drivers/codex.js';
import { DshSubagentDriver } from '../drivers/dsh-subagent.js';
import { CollabService } from '../runtime/collab-service.js';
import { LeaderboardManager } from '../runtime/leaderboard.js';
import { scanEnvironmentCatalog, watchCatalogHotReload } from '../runtime/scanner.js';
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
  const dataDir = join(homedir(), '.dsh-collab');
  const lbMgr = new LeaderboardManager(dataDir);
  const workerSessions = new Set<string>();

  const service = new CollabService({
    stateDirName: stateDir,
    onAttemptCompleted: async (outcome) => {
      const updated = await lbMgr.recordOutcome({
        agent: outcome.route.agent,
        provider: outcome.route.provider,
        model: outcome.route.model,
        taskType: outcome.taskType,
        succeeded: outcome.succeeded,
        retries: outcome.retries,
        durationMs: outcome.durationMs,
      });
      service.setBattleRecords(updated);
    },
  });
  const dshDriver = new DshSubagentDriver(() => ctx);
  service.registerDriver(dshDriver);
  service.registerDriver(new CodexDriver());
  service.registerDriver(new ClaudeDriver());
  for (const drv of createGenericCliDrivers()) {
    service.registerDriver(drv);
  }
  service.registerDriver(new AcpDriver());

  const noticeRelay = new DurableNoticeRelay();

  const isWorker = (agent?: DshAgent): boolean => {
    if (!agent) return false;
    if (workerSessions.has(agent.id)) return true;
    return false;
  };

  ctx.effect(() =>
    dshDriver.installSetupGuard(ctx, [
      'collab_get_roster',
      'collab_get_candidates',
      'collab_propose_plan',
      'collab_revise_plan',
      'collab_status',
      'collab_steer',
    ]),
  'dsh-collab: subagent worker setup guard');

  ctx.effect(() => {
    const refreshCatalog = async () => {
      const scanned = await scanEnvironmentCatalog(ctx, { probeClis: true });
      service.setCatalog(scanned.catalog);
    };
    void (async () => {
      const lb = await lbMgr.loadLeaderboard();
      service.setLeaderboards(lb.entries, lb.aliases);
      service.setBattleRecords(await lbMgr.loadBattleRecords());
      await refreshCatalog();
    })();

    const offWatch = watchCatalogHotReload(ctx, refreshCatalog);
    const offNotice = service.onNotice(async (notice) => {
      noticeRelay.enqueueOrDeliver(ctx, notice);
    });
    return () => {
      offWatch();
      offNotice();
      void service.dispose();
    };
  }, 'dsh-collab: service & catalog lifecycle');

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
    disposeWeb = registerCollabWebRoutes(ctx, service, { leaderboardManager: lbMgr });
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
