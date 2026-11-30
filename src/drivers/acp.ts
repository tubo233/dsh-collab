import { existsSync } from 'node:fs';
import { classifyError } from '../core/resilience.js';
import {
  buildMinimalEnv,
  findExecutableOnPath,
  resolveShimCommand,
  spawnManagedProcess,
  type ResolvedExecutable,
} from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export interface AcpSpawnConfig {
  cmd?: string;
  args?: string[];
}

export async function resolveAcpExecutable(spec: WorkerSessionSpec, cfg?: AcpSpawnConfig): Promise<{ exe: ResolvedExecutable; args: string[] }> {
  const explicit = cfg?.cmd ?? process.env.DSH_COLLAB_ACP_BIN;
  if (explicit && existsSync(explicit)) {
    return { exe: resolveShimCommand(explicit), args: cfg?.args ?? [] };
  }
  // Support `dsh --profile acp` when ACP subagent route specifies dsh or generic acp
  const binNames = spec.route.provider === 'dsh' ? ['dsh'] : ['dsh', 'opencode'];
  const found = await findExecutableOnPath(binNames);
  if (!found) {
    throw new Error('ACP_EXECUTABLE_NOT_FOUND: 未找到 ACP 兼容代理可执行文件');
  }
  const defaultArgs = cfg?.args ?? (binNames[0] === 'dsh' ? ['--profile', 'acp'] : ['acp']);
  return { exe: found, args: defaultArgs };
}

/**
 * Generic stdio JSON-RPC 2.0 Agent Client Protocol (ACP) worker driver.
 * Lifecycle: `initialize` -> `session/new` (confined to spec.cwd) -> `session/prompt`, streaming `session/update`.
 */
export class AcpDriver implements WorkerDriver {
  readonly id = 'acp';
  readonly supportsSteer = false;
  private readonly cfg?: AcpSpawnConfig;

  constructor(cfg?: AcpSpawnConfig) {
    this.cfg = cfg;
  }

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    const { exe, args } = await resolveAcpExecutable(spec, this.cfg);
    const proc = await spawnManagedProcess(exe, args, {
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
    });

    const onAbort = () => {
      void proc.killTree();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    let nextRpcId = 1;
    const pendingRpc = new Map<number, { resolve: (val: unknown) => void; reject: (err: Error) => void }>();

    const sendRequest = (method: string, params: Record<string, unknown>): Promise<unknown> => {
      const id = nextRpcId++;
      return new Promise((resolve, reject) => {
        pendingRpc.set(id, { resolve, reject });
        const frame = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
        proc.child.stdin?.write(frame, 'utf8');
      });
    };

    const events: AsyncIterable<NormalizedWorkerEvent> = {
      async *[Symbol.asyncIterator]() {
        const queue: NormalizedWorkerEvent[] = [];
        let notify: (() => void) | null = null;
        let ended = false;
        let stderrAll = '';

        const wake = () => {
          const fn = notify;
          notify = null;
          fn?.();
        };

        const push = (ev: NormalizedWorkerEvent) => {
          queue.push(ev);
          wake();
        };

        let buf = '';
        proc.subscribeOutput({
          onStdout(chunk) {
            buf += chunk.toString('utf8');
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const raw of lines) {
              const line = raw.trim();
              if (!line.startsWith('{')) continue;
              let msg: Record<string, unknown>;
              try {
                msg = JSON.parse(line) as Record<string, unknown>;
              } catch {
                continue;
              }
              if (typeof msg.id === 'number' && pendingRpc.has(msg.id)) {
                const p = pendingRpc.get(msg.id)!;
                pendingRpc.delete(msg.id);
                if (msg.error) {
                  const em = String((msg.error as { message?: string }).message ?? 'ACP RPC error');
                  p.reject(new Error(em));
                } else {
                  p.resolve(msg.result);
                }
                continue;
              }
              if (msg.method === 'session/update' && msg.params && typeof msg.params === 'object') {
                const p = msg.params as { kind?: string; text?: string; toolName?: string; message?: string };
                if (p.kind === 'message_delta' && p.text) push({ kind: 'message_delta', text: p.text });
                else if (p.kind === 'thinking_delta' && p.text) push({ kind: 'thinking_delta', text: p.text });
                else if (p.kind === 'tool_call' && p.toolName) push({ kind: 'tool_call', toolName: p.toolName });
                else if (p.kind === 'error' && p.message) {
                  push({ kind: 'error', errorKind: classifyError(p.message), message: p.message });
                }
              }
            }
          },
          onStderr(chunk) {
            stderrAll += chunk.toString('utf8');
          },
          onClose(code) {
            for (const [, p] of pendingRpc) {
              p.reject(new Error(stderrAll.trim() || `ACP exited cleanly or with code ${code ?? 1}`));
            }
            pendingRpc.clear();
            if (!ended) {
              ended = true;
              signal.removeEventListener('abort', onAbort);
              wake();
            }
          },
        });

        // Execute handshake in background while yielding streamed updates
        void (async () => {
          try {
            await sendRequest('initialize', { protocolVersion: 1, clientCapabilities: { tools: false } });
            const sess = (await sendRequest('session/new', {
              cwd: spec.cwd,
              model: spec.route.model,
              permissionProfile: spec.permission,
            })) as { sessionId?: string } | undefined;
            const promptRes = (await sendRequest('session/prompt', {
              sessionId: sess?.sessionId ?? spec.attemptId,
              prompt: spec.promptText,
            })) as { summary?: string } | undefined;
            push({ kind: 'turn_end', exitCode: 0, summary: promptRes?.summary });
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            push({ kind: 'error', errorKind: classifyError(m), message: m });
          } finally {
            ended = true;
            signal.removeEventListener('abort', onAbort);
            proc.child.stdin?.end();
            await proc.killTree();
            wake();
          }
        })();

        while (!ended || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift()!;
            continue;
          }
          await new Promise<void>((resolve) => {
            notify = resolve;
          });
        }
      },
    };

    return {
      pid: proc.pid,
      processStartTime: proc.startTime,
      events,
      async interrupt() {
        await proc.killTree();
      },
      async dispose() {
        await proc.killTree();
      },
    };
  }
}
