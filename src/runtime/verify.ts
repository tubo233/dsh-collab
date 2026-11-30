import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { CommandSpec } from '../core/types.js';
import { buildMinimalEnv, resolveShimCommand } from '../drivers/process-tree.js';

const execFileAsync = promisify(execFile);

export interface FileChangeRecord {
  path: string;
  oldPath?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked';
}

function globToRegex(pattern: string): RegExp {
  const norm = pattern.replace(/\\/g, '/');
  let re = '^';
  for (let i = 0; i < norm.length; i++) {
    const c = norm[i]!;
    if (c === '*' && norm[i + 1] === '*') {
      if (norm[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') {
      re += '[^/]*';
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  re += '$';
  return new RegExp(re, process.platform === 'win32' ? 'i' : '');
}

export function detectProtectedPathDrift(
  changes: readonly FileChangeRecord[],
  protectedPaths: readonly string[],
): string[] {
  if (protectedPaths.length === 0 || changes.length === 0) return [];
  const matchers = protectedPaths.map((p) => globToRegex(p));
  const drifted = new Set<string>();

  for (const ch of changes) {
    const candidates = [ch.path.replace(/\\/g, '/')];
    if (ch.oldPath) candidates.push(ch.oldPath.replace(/\\/g, '/'));
    for (const candidate of candidates) {
      if (matchers.some((m) => m.test(candidate))) {
        drifted.add(candidate);
      }
    }
  }
  return [...drifted];
}

export interface CommandVerificationResult {
  cmd: string;
  args: string[];
  passed: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export async function runVerificationCommand(
  cwd: string,
  spec: CommandSpec,
): Promise<CommandVerificationResult> {
  let cmd = spec.cmd;
  let args = [...spec.args];

  // Resolve Windows .cmd/.bat shims without shell:true
  if (process.platform === 'win32') {
    const candidateCmd = existsSync(join(cwd, 'node_modules', '.bin', `${cmd}.cmd`))
      ? join(cwd, 'node_modules', '.bin', `${cmd}.cmd`)
      : cmd;
    if (/\.cmd$/i.test(candidateCmd) && existsSync(candidateCmd)) {
      const resolved = resolveShimCommand(candidateCmd);
      cmd = resolved.cmd;
      args = [...resolved.baseArgs, ...args];
    } else if (cmd === 'npm' || cmd === 'npx') {
      const npmShim = join(process.env.APPDATA ?? '', 'npm', `${cmd}.cmd`);
      const programNpm = join(process.execPath, '..', `${cmd}.cmd`);
      const found = existsSync(programNpm) ? programNpm : existsSync(npmShim) ? npmShim : null;
      if (found) {
        const resolved = resolveShimCommand(found);
        cmd = resolved.cmd;
        args = [...resolved.baseArgs, ...args];
      }
    }
  }

  const timeoutMs = (spec.timeoutSec ?? 900) * 1000;
  const expectedExit = spec.expectExit ?? 0;

  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      env: buildMinimalEnv(), // stripped env, zero API secrets
      shell: false,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {
      cmd: spec.cmd,
      args: spec.args,
      passed: expectedExit === 0,
      exitCode: 0,
      stdout: stdout.slice(0, 16_000),
      stderr: stderr.slice(0, 16_000),
      timedOut: false,
    };
  } catch (err: unknown) {
    const e = err as { code?: number | string; killed?: boolean; stdout?: string; stderr?: string; message?: string };
    const exitCode = typeof e.code === 'number' ? e.code : 1;
    const timedOut = Boolean(e.killed);
    return {
      cmd: spec.cmd,
      args: spec.args,
      passed: !timedOut && exitCode === expectedExit,
      exitCode,
      stdout: (e.stdout ?? '').slice(0, 16_000),
      stderr: ((e.stderr ?? '') || (e.message ?? '')).slice(0, 16_000),
      timedOut,
    };
  }
}
