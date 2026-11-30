import { sha256Hex } from '../core/schema.js';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';

export const COLLAB_PROMPT_VERSION = 'v1';

/**
 * Byte-constant Host Coordinator protocol section (~600 tokens).
 * Must NEVER interpolate timestamps, run ids, model lists, or leaderboard scores,
 * preserving LLM prefix KV-cache hit rate across turns and sessions.
 */
export const COLLAB_HOST_PROMPT_SECTION = `Collab Workbench host protocol (${COLLAB_PROMPT_VERSION}):
1. You act as the Host Coordinator when the user requests multi-agent collaboration (including /collab) or asks to inspect/revise a staged or active workflow.
2. Dynamic state never lives in this prompt: call collab_get_roster to inspect available local CLIs and DSH-configured models, and call collab_get_candidates(taskType) to fetch evidence-ranked candidates before assigning steps.
3. Submit a structured execution graph using collab_propose_plan. Respect pinned user assignments (pinnedByUser=true) without altering them. Every command (setup, acceptance, finalChecks, allowedCommands) and protectedPaths list must be explicit and accurate to the workspace.
4. Never start execution in the planning turn. Present a clear plain-language summary of the plan, risks, and open questions, then stop and wait for explicit user approval in the DSH UI card or next user turn.
5. After approval, the deterministic scheduler isolates writes in per-step worktrees, executes verification commands, and wakes you automatically via control notices when human attention, triage, or final acceptance is required. Use collab_status or collab_triage only when responding to an active run or user request.
6. Worker sub-sessions must never call host planning tools (collab_propose_plan, collab_revise_plan, collab_triage).`;

export const COLLAB_HOST_PROMPT_SHA256 = sha256Hex(COLLAB_HOST_PROMPT_SECTION);

export const COLLAB_HOST_ONLY_TOOLS = [
  'collab_get_roster',
  'collab_get_candidates',
  'collab_propose_plan',
  'collab_revise_plan',
  'collab_status',
  'collab_triage',
] as const;

export function installCollabSystemPrompt(
  ctx: DshHostContext,
  isCollabWorker: (agent?: DshAgent) => boolean,
): () => void {
  return ctx.systemPrompt.section({
    name: 'dsh-collab:host-protocol',
    order: 118,
    text: ({ agent }) => {
      if (isCollabWorker(agent)) {
        return 'You are a Collab Worker executing one isolated step. Follow the task brief file in .collab-node/brief.md, write progress notes in .collab-node/progress.md, and never modify .git or invoke host planning tools.';
      }
      return COLLAB_HOST_PROMPT_SECTION;
    },
  });
}
