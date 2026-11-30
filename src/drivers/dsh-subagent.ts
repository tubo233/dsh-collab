import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export interface ActiveDshAttemptMeta {
  attemptId: string;
  nodeId: string;
  realWorktreePath: string;
  readOnly: boolean;
  onCwdFallbackDetected?: (detail: string) => void;
}

/**
 * Verifies inside `agent/pre-step` that the DSH child session has not silently
 * fallen back to the parent repository directory (dsh-working-directory `ensure()` pitfall).
 */
export function verifyDshSubagentBoundary(
  agent: DshAgent,
  meta: ActiveDshAttemptMeta,
  getEffectiveCwd?: (agent: DshAgent) => string | undefined,
): { ok: boolean; reason?: string } {
  const sentinelFile = join(meta.realWorktreePath, '.collab-node', 'worktree-sentinel.json');
  if (!existsSync(meta.realWorktreePath) || !existsSync(sentinelFile)) {
    return {
      ok: false,
      reason: `WORKTREE_MISSING: 独立工作区 ${meta.realWorktreePath} 不存在或哨兵丢失，拒绝执行以保护主仓库`,
    };
  }
  try {
    const sentinel = JSON.parse(readFileSync(sentinelFile, 'utf8')) as { attemptId?: string };
    if (sentinel.attemptId !== meta.attemptId) {
      return {
        ok: false,
        reason: `SENTINEL_MISMATCH: 工作区哨兵属于 ${sentinel.attemptId ?? 'unknown'}，非当前尝试 ${meta.attemptId}`,
      };
    }
  } catch {
    return { ok: false, reason: 'SENTINEL_CORRUPT: 无法读取工作区哨兵' };
  }

  const rawEffective = getEffectiveCwd?.(agent) ?? agent.session?.header?.cwd;
  if (rawEffective) {
    try {
      const normEffective = realpathSync(rawEffective);
      const normExpected = realpathSync(meta.realWorktreePath);
      if (normEffective.toLowerCase() !== normExpected.toLowerCase()) {
        return {
          ok: false,
          reason: `CWD_FALLBACK_DETECTED: 子会话当前目录 (${normEffective}) 已偏离独立工作区 (${normExpected})`,
        };
      }
    } catch {
      return { ok: false, reason: `CWD_UNRESOLVABLE: 无法解析工作目录 ${rawEffective}` };
    }
  }
  return { ok: true };
}

export class DshSubagentDriver implements WorkerDriver {
  readonly id = 'dsh';
  readonly supportsSteer = true;
  private readonly getCtx: () => DshHostContext;
  private readonly getEffectiveCwd?: (agent: DshAgent) => string | undefined;
  private readonly activeMeta = new Map<string, ActiveDshAttemptMeta>();

  constructor(
    getCtx: () => DshHostContext,
    opts?: { getEffectiveCwd?: (agent: DshAgent) => string | undefined },
  ) {
    this.getCtx = getCtx;
    this.getEffectiveCwd = opts?.getEffectiveCwd;
  }

  /**
   * Installs continuable setup & pre-step boundary guard on childCtx / ctx.
   * Must be registered during plugin mount for cold-resume safety.
   */
  installSetupGuard(ctx: DshHostContext, hostOnlyTools: readonly string[]): () => void {
    const activeMeta = this.activeMeta;
    const getEffectiveCwd = this.getEffectiveCwd;
    const disposers: Array<() => void> = [];

    if (typeof ctx.subagents?.registerContinuableSetup === 'function') {
      ctx.subagents.registerContinuableSetup((childCtx) => {
        const child = childCtx.agent;
        if (!child) return;
        const meta = activeMeta.get(child.id);
        if (!meta) return;

        const denyTools = [...hostOnlyTools];
        if (meta.readOnly) {
          denyTools.push('write_file', 'edit_file', 'delete_file', 'run_command', 'bash', 'shell');
        }
        const revokeTools = childCtx.tools.restrict({ deny: denyTools });
        const stopPreStep = childCtx.on('agent/pre-step', (payload: { agent?: DshAgent }, next: () => unknown) => {
          const target = payload?.agent ?? child;
          const check = verifyDshSubagentBoundary(target, meta, getEffectiveCwd);
          if (!check.ok) {
            meta.onCwdFallbackDetected?.(check.reason ?? 'cwd guard rejected');
            return { kind: 'reject' };
          }
          return next();
        });
        return () => {
          stopPreStep();
          revokeTools();
        };
      });
    }

    // Fallback global pre-step guard for hosts/tests without registerContinuableSetup
    disposers.push(
      ctx.on('agent/pre-step', (payload: { agent?: DshAgent }, next: () => unknown) => {
        const agent = payload?.agent;
        if (agent) {
          const meta = activeMeta.get(agent.id);
          if (meta) {
            const check = verifyDshSubagentBoundary(agent, meta, getEffectiveCwd);
            if (!check.ok) {
              meta.onCwdFallbackDetected?.(check.reason ?? 'cwd guard rejected');
              return { kind: 'reject' };
            }
          }
        }
        return next();
      }),
    );

    return () => {
      for (const d of disposers) d();
    };
  }

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    const ctx = this.getCtx();
    if (!ctx.subagents?.startActivation) {
      throw new Error('DSH_SUBAGENTS_UNAVAILABLE: 宿主未提供 ctx.subagents.startActivation');
    }

    const parent = spec.captainSessionId ? ctx.agents.get(spec.captainSessionId) : ctx.agents.list()[0];
    if (!parent) {
      throw new Error('DSH_CAPTAIN_NOT_FOUND: 找不到活动的主持人会话');
    }

    const childId = spec.reservedSessionId ?? `dsh-w-${spec.attemptId}`;
    let guardRejection: string | null = null;
    const queue: NormalizedWorkerEvent[] = [];
    let notifyQueue: (() => void) | null = null;
    let finished = false;

    const pushEvent = (ev: NormalizedWorkerEvent) => {
      queue.push(ev);
      notifyQueue?.();
      notifyQueue = null;
    };

    this.activeMeta.set(childId, {
      attemptId: spec.attemptId,
      nodeId: spec.nodeId,
      realWorktreePath: spec.cwd,
      readOnly: spec.permission === 'read-only',
      onCwdFallbackDetected: (reason) => {
        guardRejection = reason;
        pushEvent({ kind: 'error', errorKind: 'crash', message: reason });
      },
    });

    const offStream = ctx.on('agent/assistant-stream', (payload: { agent?: DshAgent; frame?: { kind?: string; text?: string } }) => {
      if (payload?.agent?.id !== childId) return;
      if (payload.frame?.text) {
        pushEvent({ kind: 'message_delta', text: payload.frame.text });
      }
    });

    const offSessionEv = ctx.on('session/event', (session: { id?: string }, ev: { type?: string; data?: Record<string, unknown> }) => {
      if (session?.id !== childId) return;
      if (ev.type === 'tool/call') {
        pushEvent({ kind: 'tool_call', toolName: String(ev.data?.name ?? 'tool') });
      } else if (ev.type === 'tool/result') {
        pushEvent({ kind: 'tool_result', toolName: String(ev.data?.name ?? 'tool'), ok: true });
      }
    });

    const activation = await ctx.subagents.startActivation({
      provider: 'spawn',
      label: `dsh-collab:${spec.nodeId}`,
      childId,
      request: {
        parent,
        cwd: spec.cwd,
        prompt: [{ type: 'text', text: spec.promptText }],
        agentOptions: {
          provider: spec.route.provider,
          model: spec.route.model,
          ...(spec.route.effort ? { reasoningEffort: ReasoningEffortId(spec.route.effort) } : {}),
        },
      },
      signal,
      delivery: 'caller',
    });

    void activation.result
      .then(() => {
        if (!guardRejection) {
          pushEvent({ kind: 'turn_end', exitCode: 0, summary: 'DSH subagent completed' });
        }
      })
      .catch((err) => {
        if (!guardRejection) {
          pushEvent({
            kind: 'error',
            errorKind: 'unknown',
            message: err instanceof Error ? err.message : String(err),
          });
        }
      })
      .finally(() => {
        finished = true;
        offStream();
        offSessionEv();
        this.activeMeta.delete(childId);
        notifyQueue?.();
      });

    const events: AsyncIterable<NormalizedWorkerEvent> = {
      async *[Symbol.asyncIterator]() {
        while (!finished || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift()!;
            continue;
          }
          await new Promise<void>((resolve) => {
            notifyQueue = resolve;
          });
        }
      },
    };

    return {
      sessionId: activation.childId,
      events,
      async interrupt() {
        activation.dispose?.();
      },
      async dispose() {
        activation.dispose?.();
        offStream();
        offSessionEv();
      },
    };
  }
}
