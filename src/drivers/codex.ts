import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { classifyError } from '../core/resilience.js';
import type { PermissionProfile } from '../core/types.js';
import {
  buildMinimalEnv,
  findExecutableOnPath,
  resolveShimCommand,
  spawnManagedProcess,
  type ResolvedExecutable,
} from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export function resolveCodexExecutable(): Promise<ResolvedExecutable | null> {
  const explicit = process.env.DSH_COLLAB_CODEX_BIN;
  if (explicit && existsSync(explicit)) {
    return Promise.resolve(resolveShimCommand(explicit));
  }
  if (process.platform === 'win32' && process.env.APPDATA) {
    const entryJs = join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (existsSync(entryJs)) {
      return Promise.resolve({ cmd: process.execPath, baseArgs: [entryJs] });
    }
  }
  return findExecutableOnPath(['codex']);
}

export function codexSandboxArgs(permission: PermissionProfile): string[] {
  switch (permission) {
    case 'read-only':
      return ['-s', 'read-only'];
    case 'workspace-write':
      return ['-s', 'workspace-write'];
    case 'full-auto':
      return ['--dangerously-bypass-approvals-and-sandbox'];
  }
}

export function buildCodexExecArgs(spec: WorkerSessionSpec, lastMessagePath: string): string[] {
  // Never pass --add-dir <mainRepo>; keep worker confined strictly to spec.cwd (its own worktree)
  const args: string[] = [
    'exec',
    '--json',
    '--skip-git-repo-check',
    '-C',
    spec.cwd,
    ...codexSandboxArgs(spec.permission),
    '-o',
    lastMessagePath,
  ];
  if (spec.route.model) {
    args.push('-m', spec.route.model);
  }
  if (spec.route.effort !== null) {
    args.push('-c', `model_reasoning_effort=${spec.route.effort}`);
  }
  args.push('-'); // read prompt cleanly from stdin
  return args;
}

export function parseCodexJsonlLine(line: string): NormalizedWorkerEvent[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) return [];
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return [];
  }
  const type = String(obj.type ?? '');
  const out: NormalizedWorkerEvent[] = [];

  if (type === 'item.completed' && obj.item && typeof obj.item === 'object') {
    const item = obj.item as { type?: string; text?: string; command?: string; exit_code?: number };
    if (item.type === 'agent_message' && item.text) {
      out.push({ kind: 'message_delta', text: item.text });
    } else if (item.type === 'reasoning' && item.text) {
      out.push({ kind: 'thinking_delta', text: item.text });
    } else if (item.type === 'command_execution') {
      out.push({
        kind: 'tool_result',
        toolName: 'shell',
        ok: item.exit_code === 0,
        summary: item.command,
      });
    }
  } else if (type === 'item.started' && obj.item && typeof obj.item === 'object') {
    const item = obj.item as { type?: string; command?: string };
    if (item.type === 'command_execution') {
      out.push({ kind: 'tool_call', toolName: 'shell', argsSummary: item.command });
    }
  } else if (type === 'turn.completed' && obj.usage && typeof obj.usage === 'object') {
    const u = obj.usage as { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number };
    out.push({
      kind: 'usage',
      inputTokens: u.input_tokens ?? 0,
      cachedInputTokens: u.cached_input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
    });
  } else if (type === 'error' || type === 'turn.failed') {
    const msg = String(obj.message ?? (obj.error as { message?: string } | undefined)?.message ?? 'Codex failed');
    out.push({ kind: 'error', errorKind: classifyError(msg), message: msg });
  }
  return out;
}

export class CodexDriver implements WorkerDriver {
  readonly id = 'codex';
  readonly supportsSteer = false;

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    const exe = await resolveCodexExecutable();
    if (!exe) {
      throw new Error('CODEX_NOT_FOUND: 未找到本机 codex 可执行文件');
    }
    const lastMsgPath = join(spec.cwd, '.collab-node', 'last-message.md');
    const args = buildCodexExecArgs(spec, lastMsgPath);
    const proc = await spawnManagedProcess(exe, args, {
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
    });

    proc.child.stdin?.write(spec.promptText, 'utf8');
    proc.child.stdin?.end();

    const onAbort = () => {
      void proc.killTree();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const events: AsyncIterable<NormalizedWorkerEvent> = {
      async *[Symbol.asyncIterator]() {
        const queue: NormalizedWorkerEvent[] = [];
        let notify: (() => void) | null = null;
        let ended = false;
        let stderrAll = '';

        const push = (ev: NormalizedWorkerEvent) => {
          queue.push(ev);
          notify?.();
          notify = null;
        };

        let buf = '';
        proc.subscribeOutput({
          onStdout(chunk) {
            buf += chunk.toString('utf8');
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const line of lines) {
              for (const ev of parseCodexJsonlLine(line)) push(ev);
            }
          },
          onStderr(chunk) {
            stderrAll += chunk.toString('utf8');
          },
          onClose(code) {
            if (buf.trim()) {
              for (const ev of parseCodexJsonlLine(buf)) push(ev);
            }
            const exitCode = code ?? 1;
            if (exitCode !== 0 && !queue.some((e) => e.kind === 'error')) {
              push({
                kind: 'error',
                errorKind: classifyError(stderrAll, exitCode),
                message: stderrAll.trim() || `codex exited with code ${exitCode}`,
              });
            } else {
              push({ kind: 'turn_end', exitCode });
            }
            ended = true;
            signal.removeEventListener('abort', onAbort);
            notify?.();
          },
        });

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
