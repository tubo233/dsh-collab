import { existsSync } from 'node:fs';
import { classifyError } from '../core/resilience.js';
import type { PermissionProfile } from '../core/types.js';
import {
  buildMinimalEnv,
  findExecutableOnPath,
  resolveShimCommand,
  startStreamingCliSession,
  type ResolvedExecutable,
} from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export function resolveClaudeExecutable(): Promise<ResolvedExecutable | null> {
  const explicit = process.env.DSH_COLLAB_CLAUDE_BIN;
  if (explicit && existsSync(explicit)) {
    return Promise.resolve(resolveShimCommand(explicit));
  }
  return findExecutableOnPath(['claude']);
}

export function claudePermissionArgs(permission: PermissionProfile): string[] {
  switch (permission) {
    case 'read-only':
      return ['--permission-mode', 'plan'];
    case 'workspace-write':
      return ['--permission-mode', 'acceptEdits'];
    case 'full-auto':
      return ['--dangerously-skip-permissions'];
  }
}

export function buildClaudeArgs(spec: WorkerSessionSpec): string[] {
  const args: string[] = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--strict-mcp-config',
    ...claudePermissionArgs(spec.permission),
  ];
  if (spec.route.model) {
    args.push('--model', spec.route.model);
  }
  if (spec.route.effort !== null) {
    args.push('--effort', spec.route.effort);
  }
  return args;
}

export function parseClaudeStreamLine(line: string): NormalizedWorkerEvent[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) return [];
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return [];
  }

  const out: NormalizedWorkerEvent[] = [];
  const type = String(obj.type ?? '');

  if (type === 'assistant' && obj.message && typeof obj.message === 'object') {
    const content = (obj.message as { content?: unknown[] }).content;
    if (Array.isArray(content)) {
      for (const blk of content) {
        if (!blk || typeof blk !== 'object') continue;
        const b = blk as { type?: string; text?: string; thinking?: string; name?: string; input?: unknown };
        if (b.type === 'text' && b.text) out.push({ kind: 'message_delta', text: b.text });
        else if (b.type === 'thinking' && b.thinking) out.push({ kind: 'thinking_delta', text: b.thinking });
        else if (b.type === 'tool_use' && b.name) {
          out.push({ kind: 'tool_call', toolName: b.name, argsSummary: JSON.stringify(b.input ?? {}).slice(0, 120) });
        }
      }
    }
  } else if (type === 'result') {
    if (obj.is_error) {
      const msg = String(obj.result ?? 'Claude returned error result');
      out.push({ kind: 'error', errorKind: classifyError(msg), message: msg });
    } else {
      const u = obj.usage as { input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number } | undefined;
      if (u) {
        out.push({
          kind: 'usage',
          inputTokens: u.input_tokens ?? 0,
          cachedInputTokens: u.cache_read_input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          estimatedCostUsd: typeof obj.total_cost_usd === 'number' ? obj.total_cost_usd : undefined,
        });
      }
      if (typeof obj.result === 'string' && obj.result.trim()) {
        out.push({ kind: 'message_delta', text: obj.result });
      }
    }
  } else if (type === 'error') {
    const msg = String((obj.error as { message?: string } | undefined)?.message ?? obj.message ?? 'Claude error');
    out.push({ kind: 'error', errorKind: classifyError(msg), message: msg });
  }
  return out;
}

export class ClaudeDriver implements WorkerDriver {
  readonly id = 'claude';
  readonly supportsSteer = false;

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    const exe = await resolveClaudeExecutable();
    if (!exe) {
      throw new Error('CLAUDE_NOT_FOUND: 未找到本机 claude 可执行文件');
    }
    return startStreamingCliSession({
      driverLabel: 'claude',
      executable: exe,
      args: buildClaudeArgs(spec),
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
      stdinText: spec.promptText,
      signal,
      parseLine: parseClaudeStreamLine,
    });
  }
}
