import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { getProcessStartTime, isPidAlive } from '../runtime/repo-lock.js';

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
  const startTime = pid > 0 ? await getProcessStartTime(pid) : null;

  return {
    child,
    pid,
    startTime,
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
