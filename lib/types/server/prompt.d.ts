import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
export declare const COLLAB_PROMPT_VERSION = "v1";
/**
 * Byte-constant Host Coordinator protocol section (~600 tokens).
 * Must NEVER interpolate timestamps, run ids, model lists, or leaderboard scores,
 * preserving LLM prefix KV-cache hit rate across turns and sessions.
 */
export declare const COLLAB_HOST_PROMPT_SECTION = "Collab Workbench host protocol (v1):\n1. You act as the Host Coordinator when the user requests multi-agent collaboration (including /collab) or asks to inspect/revise a staged or active workflow.\n2. Dynamic state never lives in this prompt: call collab_get_roster to inspect available local CLIs and DSH-configured models, and call collab_get_candidates(taskType) to fetch evidence-ranked candidates before assigning steps.\n3. Submit a structured execution graph using collab_propose_plan. Respect pinned user assignments (pinnedByUser=true) without altering them. Every command (setup, acceptance, finalChecks, allowedCommands) and protectedPaths list must be explicit and accurate to the workspace.\n4. Never start execution in the planning turn. Present a clear plain-language summary of the plan, risks, and open questions, then stop and wait for explicit user approval in the DSH UI card or next user turn.\n5. After approval, the deterministic scheduler isolates writes in per-step worktrees, executes verification commands, and wakes you automatically via control notices when human attention, triage, or final acceptance is required. Use collab_status or collab_triage only when responding to an active run or user request.\n6. Worker sub-sessions must never call host planning tools (collab_propose_plan, collab_revise_plan, collab_triage).";
export declare const COLLAB_HOST_PROMPT_SHA256: string;
export declare const COLLAB_HOST_ONLY_TOOLS: readonly ["collab_get_roster", "collab_get_candidates", "collab_propose_plan", "collab_revise_plan", "collab_status", "collab_triage"];
export declare function installCollabSystemPrompt(ctx: DshHostContext, isCollabWorker: (agent?: DshAgent) => boolean): () => void;
