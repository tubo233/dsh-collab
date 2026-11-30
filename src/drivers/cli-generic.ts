import { existsSync } from 'node:fs';
import { classifyError } from '../core/resilience.js';
import {
  buildMinimalEnv,
  findExecutableOnPath,
  resolveShimCommand,
  startStreamingCliSession,
  type ResolvedExecutable,
} from './process-tree.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export type GenericCliKind = 'grok' | 'agy' | 'qwen' | 'opencode' | 'gemini' | 'pi';

export interface GenericCliProfile {
  id: GenericCliKind;
  binaryNames: string[];
  envVar: string;
  detectEmptyExitZero?: boolean;
  buildArgs: (spec: WorkerSessionSpec) => string[];
  parseLine: (line: string) => NormalizedWorkerEvent[];
}

export function parseGenericStreamJsonLine(line: string): NormalizedWorkerEvent[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (!trimmed.startsWith('{')) {
    return [{ kind: 'message_delta', text: trimmed }];
  }
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return [{ kind: 'message_delta', text: trimmed }];
  }

  const out: NormalizedWorkerEvent[] = [];
  const type = String(obj.type ?? '');
  if (type === 'error' || obj.is_error === true || obj.error) {
    const msg = String(
      (obj.error as { message?: string } | undefined)?.message ??
        obj.message ??
        obj.result ??
        'CLI reported error',
    );
    out.push({ kind: 'error', errorKind: classifyError(msg), message: msg });
    return out;
  }

  const textCandidate =
    typeof obj.text === 'string'
      ? obj.text
      : typeof obj.content === 'string'
        ? obj.content
        : typeof obj.delta === 'string'
          ? obj.delta
          : typeof obj.response === 'string'
            ? obj.response
            : typeof obj.result === 'string'
              ? obj.result
              : undefined;
  if (textCandidate) {
    out.push({ kind: 'message_delta', text: textCandidate });
  }

  if (obj.usage && typeof obj.usage === 'object') {
    const u = obj.usage as { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number };
    out.push({
      kind: 'usage',
      inputTokens: u.input_tokens ?? 0,
      cachedInputTokens: u.cached_input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
    });
  }
  return out;
}

export const GENERIC_CLI_PROFILES: Record<GenericCliKind, GenericCliProfile> = {
  grok: {
    id: 'grok',
    binaryNames: ['grok'],
    envVar: 'DSH_COLLAB_GROK_BIN',
    buildArgs: (spec) => [
      '-p',
      '--output-format',
      'streaming-json',
      '--offline',
      '--no-mcp',
      ...(spec.route.model ? ['-m', spec.route.model] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
  agy: {
    id: 'agy',
    binaryNames: ['agy', 'antigravity'],
    envVar: 'DSH_COLLAB_AGY_BIN',
    detectEmptyExitZero: true,
    buildArgs: (spec) => [
      '-p',
      '--output-format',
      'stream-json',
      ...(spec.route.model ? ['--model', spec.route.model] : []),
      ...(spec.permission === 'read-only' ? ['--read-only'] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
  qwen: {
    id: 'qwen',
    binaryNames: ['qwen'],
    envVar: 'DSH_COLLAB_QWEN_BIN',
    buildArgs: (spec) => [
      '-p',
      '--output-format',
      'stream-json',
      ...(spec.route.model ? ['-m', spec.route.model] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
  opencode: {
    id: 'opencode',
    binaryNames: ['opencode'],
    envVar: 'DSH_COLLAB_OPENCODE_BIN',
    buildArgs: (spec) => [
      'run',
      '--format',
      'json',
      ...(spec.route.model ? ['-m', spec.route.model] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
  gemini: {
    id: 'gemini',
    binaryNames: ['gemini'],
    envVar: 'DSH_COLLAB_GEMINI_BIN',
    buildArgs: (spec) => [
      '-p',
      '--output-format',
      'stream-json',
      ...(spec.route.model ? ['-m', spec.route.model] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
  pi: {
    id: 'pi',
    binaryNames: ['pi'],
    envVar: 'DSH_COLLAB_PI_BIN',
    buildArgs: (spec) => [
      '--mode',
      'json',
      ...(spec.route.model ? ['--model', spec.route.model] : []),
    ],
    parseLine: parseGenericStreamJsonLine,
  },
};

export async function resolveGenericCliExecutable(kind: GenericCliKind): Promise<ResolvedExecutable | null> {
  const profile = GENERIC_CLI_PROFILES[kind];
  const explicit = process.env[profile.envVar];
  if (explicit && existsSync(explicit)) {
    return resolveShimCommand(explicit);
  }
  return findExecutableOnPath(profile.binaryNames);
}

export class GenericCliDriver implements WorkerDriver {
  readonly id: GenericCliKind;
  readonly supportsSteer = false;

  constructor(kind: GenericCliKind) {
    this.id = kind;
  }

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    const profile = GENERIC_CLI_PROFILES[this.id];
    const exe = await resolveGenericCliExecutable(this.id);
    if (!exe) {
      throw new Error(`${this.id.toUpperCase()}_NOT_FOUND: 未找到本机 ${this.id} 可执行文件`);
    }
    return startStreamingCliSession({
      driverLabel: this.id,
      executable: exe,
      args: profile.buildArgs(spec),
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
      stdinText: spec.promptText,
      signal,
      parseLine: profile.parseLine,
      detectEmptySuccessAsError: profile.detectEmptyExitZero,
    });
  }
}

export function createGenericCliDrivers(): GenericCliDriver[] {
  return (Object.keys(GENERIC_CLI_PROFILES) as GenericCliKind[]).map((k) => new GenericCliDriver(k));
}
