import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { classifyError } from '../core/resilience.js';
import { getProcessStartTime, isPidAlive } from '../runtime/repo-lock.js';
import type { NormalizedWorkerEvent, WorkerSession } from './types.js';

const execFileAsync = promisify(execFile);

export interface ResolvedExecutable {
  cmd: string;
  baseArgs: string[];
}

/**
 * Resolves a Windows `.cmd` npm shim into `{ cmd: node.exe, baseArgs: [entry.js] }`
 * so child processes always spawn with `shell: false` (avoiding CVE-2024-27980 & injection).
 */
export function resolveShimCommand(binPath: string): ResolvedExecutable {
  if (process.platform !== 'win32' || !/\.cmd$/i.test(binPath)) {
    return { cmd: binPath, baseArgs: [] };
  }
  if (!existsSync(binPath)) {
    return { cmd: binPath, baseArgs: [] };
  }
  const content = readFileSync(binPath, 'utf8');
  const dp0 = dirname(binPath);
  // Standard npm .cmd shim pattern: "%~dp0\node_modules\...\bin\foo.js" %*
  const match = content.match(/"%dp0%\\([^"]+\.(?:m?js|cjs))"/i) ?? content.match(/"%~dp0\\([^"]+\.(?:m?js|cjs))"/i);
  if (match && match[1]) {
    const targetJs = resolve(dp0, match[1]);
    if (existsSync(targetJs)) {
      const localNode = join(dp0, 'node.exe');
      const nodeExe = existsSync(localNode) ? localNode : process.execPath;
      return { cmd: nodeExe, baseArgs: [targetJs] };
    }
  }
  return { cmd: binPath, baseArgs: [] };
}

export async function findExecutableOnPath(names: readonly string[]): Promise<ResolvedExecutable | null> {
  const tool = process.platform === 'win32' ? 'where.exe' : 'which';
  for (const name of names) {
    try {
      const { stdout } = await execFileAsync(tool, [name], { windowsHide: true, timeout: 4000 });
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && existsSync(l));
      if (lines.length === 0) continue;
      // Prefer .exe over .cmd when both exist
      const exe = lines.find((l) => /\.exe$/i.test(l));
      if (exe) return { cmd: exe, baseArgs: [] };
      const cmdShim = lines.find((l) => /\.cmd$/i.test(l));
      if (cmdShim) return resolveShimCommand(cmdShim);
      return { cmd: lines[0]!, baseArgs: [] };
    } catch {
      // try next name
    }
  }
  return null;
}

const SAFE_MINIMAL_ENV_KEYS =
  process.platform === 'win32'
    ? ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'COMSPEC', 'ComSpec', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'PATHEXT', 'NODE_OPTIONS']
    : ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'USER'];

export function buildMinimalEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of SAFE_MINIMAL_ENV_KEYS) {
    const val = process.env[k];
    if (val !== undefined) env[k] = val;
  }
  for (const [k, v] of Object.entries(extra)) {
    env[k] = v;
  }
  return env;
}

export interface ManagedProcessHandle {
  child: ChildProcess;
  pid: number;
  startTime: string | null;
  killTree(): Promise<'killed' | 'already_dead' | 'identity_mismatch'>;
  subscribeOutput(handlers: {
    onStdout?: (chunk: Buffer) => void;
    onStderr?: (chunk: Buffer) => void;
    onClose?: (code: number | null) => void;
  }): void;
}

export async function spawnManagedProcess(
  executable: ResolvedExecutable,
  args: readonly string[],
  opts: {
    cwd: string;
    env?: Record<string, string>;
    stdio?: ['pipe' | 'ignore', 'pipe', 'pipe'];
  },
): Promise<ManagedProcessHandle> {
  const child = spawn(executable.cmd, [...executable.baseArgs, ...args], {
    cwd: opts.cwd,
    env: opts.env ?? buildMinimalEnv(),
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: opts.stdio ?? ['pipe', 'pipe', 'pipe'],
  });
  const pid = child.pid ?? -1;

  // Buffer early stdout/stderr/close events synchronously so fast-exiting CLIs never drop output or close
  const earlyStdout: Buffer[] = [];
  const earlyStderr: Buffer[] = [];
  let closed = false;
  let closedCode: number | null = null;
  let subscriber: {
    onStdout?: (chunk: Buffer) => void;
    onStderr?: (chunk: Buffer) => void;
    onClose?: (code: number | null) => void;
  } | null = null;

  child.stdout?.on('data', (chunk: Buffer) => {
    if (subscriber) subscriber.onStdout?.(chunk);
    else earlyStdout.push(chunk);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    if (subscriber) subscriber.onStderr?.(chunk);
    else earlyStderr.push(chunk);
  });
  child.on('close', (code) => {
    closed = true;
    closedCode = code;
    subscriber?.onClose?.(code);
  });

  const startTime = pid > 0 ? await getProcessStartTime(pid) : null;

  return {
    child,
    pid,
    startTime,
    subscribeOutput(handlers) {
      subscriber = handlers;
      for (const c of earlyStdout.splice(0)) handlers.onStdout?.(c);
      for (const c of earlyStderr.splice(0)) handlers.onStderr?.(c);
      if (closed) handlers.onClose?.(closedCode);
    },
    async killTree() {
      if (pid <= 0 || !isPidAlive(pid)) return 'already_dead';
      if (startTime !== null) {
        const currentStart = await getProcessStartTime(pid);
        if (currentStart !== null && currentStart !== startTime) {
          // PID reused by an unrelated process — refuse to kill
          return 'identity_mismatch';
        }
      }
      if (process.platform === 'win32') {
        try {
          await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], {
            windowsHide: true,
            timeout: 5000,
          });
          return 'killed';
        } catch {
          return isPidAlive(pid) ? 'identity_mismatch' : 'already_dead';
        }
      }
      try {
        process.kill(-pid, 'SIGKILL');
        return 'killed';
      } catch {
        try {
          child.kill('SIGKILL');
          return 'killed';
        } catch {
          return 'already_dead';
        }
      }
    },
  };
}

/**
 * Runs a managed CLI subprocess whose stdout emits JSON/text lines and converts them
 * into `NormalizedWorkerEvent`s with full process-tree abort cleanup.
 */
export async function startStreamingCliSession(opts: {
  driverLabel: string;
  executable: ResolvedExecutable;
  args: readonly string[];
  cwd: string;
  env?: Record<string, string>;
  stdinText?: string;
  signal: AbortSignal;
  parseLine: (line: string) => NormalizedWorkerEvent[];
  detectEmptySuccessAsError?: boolean;
}): Promise<WorkerSession> {
  const proc = await spawnManagedProcess(opts.executable, opts.args, {
    cwd: opts.cwd,
    env: opts.env ?? buildMinimalEnv(),
  });

  if (opts.stdinText !== undefined) {
    proc.child.stdin?.write(opts.stdinText, 'utf8');
    proc.child.stdin?.end();
  }

  const onAbort = () => {
    void proc.killTree();
  };
  opts.signal.addEventListener('abort', onAbort, { once: true });

  const events: AsyncIterable<NormalizedWorkerEvent> = {
    async *[Symbol.asyncIterator]() {
      const queue: NormalizedWorkerEvent[] = [];
      let notify: (() => void) | null = null;
      let ended = false;
      let stderrAll = '';
      let sawAssistantContent = false;
      let sawError = false;

      const push = (ev: NormalizedWorkerEvent) => {
        if (ev.kind === 'message_delta' && ev.text.trim().length > 0) sawAssistantContent = true;
        if (ev.kind === 'file_change') sawAssistantContent = true;
        if (ev.kind === 'error') sawError = true;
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
            for (const ev of opts.parseLine(line)) push(ev);
          }
        },
        onStderr(chunk) {
          stderrAll += chunk.toString('utf8');
        },
        onClose(code) {
          if (buf.trim()) {
            for (const ev of opts.parseLine(buf)) push(ev);
          }
          const exitCode = code ?? 1;
          if (exitCode !== 0 && !sawError) {
            push({
              kind: 'error',
              errorKind: classifyError(stderrAll, exitCode),
              message: stderrAll.trim() || `${opts.driverLabel} exited with code ${exitCode}`,
            });
          } else if (
            exitCode === 0 &&
            opts.detectEmptySuccessAsError &&
            !sawAssistantContent &&
            !sawError
          ) {
            push({
              kind: 'error',
              errorKind: classifyError(stderrAll || 'empty response with exit 0'),
              message: `${opts.driverLabel} returned exit 0 with empty response (${stderrAll.trim() || 'possible silent quota/auth rejection'})`,
            });
          } else if (!sawError) {
            push({ kind: 'turn_end', exitCode });
          }
          ended = true;
          opts.signal.removeEventListener('abort', onAbort);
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
