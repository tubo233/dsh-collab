import { defineTool } from '@deepseek-ai/dsh-tools';
import { computePlanFreezeHash } from '../core/schema.js';
import type { PlanSpec, TaskType } from '../core/types.js';
import type { CollabService } from '../runtime/collab-service.js';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';

function assertHostCaller(agent: DshAgent | undefined, isWorker: (a: DshAgent) => boolean): DshAgent {
  if (!agent) throw new Error('collab tools require an active calling agent');
  if (isWorker(agent)) {
    throw new Error('UNAUTHORIZED: collab worker sub-sessions cannot invoke host coordination tools');
  }
  return agent;
}

export function registerCollabTools(
  ctx: DshHostContext,
  service: CollabService,
  isWorker: (a: DshAgent) => boolean,
): () => void {
  const disposers: Array<() => void> = [];

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_get_roster',
        description: 'List all enabled local CLI agents, DSH-configured models, and credential readiness.',
        parameters: {},
        async execute(_args, exec) {
          assertHostCaller(exec.agent, isWorker);
          return {
            catalog: service.getCatalog(),
          };
        },
      }),
    ),
  );

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_get_candidates',
        description: 'Rank ready agents and DSH models for a given taskType using leaderboard data and local records.',
        parameters: {
          taskType: { type: 'string', required: true, description: 'Task type enum value.' },
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const taskType = String(args.taskType ?? 'implementation') as TaskType;
          return {
            taskType,
            candidates: service.getCandidates(taskType).slice(0, 8),
          };
        },
      }),
    ),
  );

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_propose_plan',
        description: 'Submit a structured collaboration plan DAG for user review. Never executes before user approval.',
        parameters: {
          plan: { type: 'object', required: true, description: 'Full PlanSpec JSON object.' },
        },
        async execute(args, exec) {
          const captain = assertHostCaller(exec.agent, isWorker);
          const workspacePath = captain.session.header.cwd ?? process.cwd();
          const plan = args.plan as PlanSpec;
          const { run, softWarnings } = await service.proposePlan({
            workspacePath,
            captainSessionId: captain.id,
            plan,
          });
          return {
            runId: run.runId,
            revision: run.revision,
            planHash: computePlanFreezeHash(run.plan),
            status: run.status,
            softWarnings,
            message: 'Plan staged awaiting user approval in the Collab panel.',
          };
        },
      }),
    ),
  );

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_revise_plan',
        description: 'Revise an unapproved staged plan while respecting pinned user assignments.',
        parameters: {
          runId: { type: 'string', required: true },
          expectedRevision: { type: 'number', required: true },
          plan: { type: 'object', required: true },
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const { run, softWarnings } = await service.revisePlan({
            runId: String(args.runId),
            expectedRevision: Number(args.expectedRevision),
            plan: args.plan as PlanSpec,
          });
          return {
            runId: run.runId,
            revision: run.revision,
            planHash: computePlanFreezeHash(run.plan),
            status: run.status,
            softWarnings,
          };
        },
      }),
    ),
  );

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_status',
        description: 'Inspect current run status, step states, and verification evidence.',
        parameters: {
          runId: { type: 'string', description: 'Optional runId; omits to list active runs.' },
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          if (typeof args.runId === 'string' && args.runId.trim() !== '') {
            return { run: service.getRun(args.runId.trim()) ?? null };
          }
          return { runs: service.listRuns() };
        },
      }),
    ),
  );

  disposers.push(
    ctx.tools.register(
      defineTool({
        name: 'collab_triage',
        description: 'Record host triage guidance for a blocked or failed step.',
        parameters: {
          runId: { type: 'string', required: true },
          nodeId: { type: 'string', required: true },
          recommendation: { type: 'string', required: true },
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const run = service.getRun(String(args.runId));
          if (!run) throw new Error(`RUN_NOT_FOUND: ${String(args.runId)}`);
          return {
            accepted: true,
            runId: run.runId,
            nodeId: String(args.nodeId),
            recommendation: String(args.recommendation),
          };
        },
      }),
    ),
  );

  return () => {
    for (const d of disposers.reverse()) d();
  };
}
