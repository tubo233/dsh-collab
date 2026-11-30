import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RepoLockRecord {
  ownerId: string;
  epoch: number;
  host: string;
  pid: number;
  processStartTime: string | null;
  runId: string;
  repoCommonDir: string;
  acquiredAt: string;
}

export async function resolvePhysicalRepoIdentity(workspacePath: string): Promise<{
  isGit: boolean;
  repoCommonDir: string;
  repoKeyHash: string;
}> {
  const abs = await realpath(workspacePath).catch(() => workspacePath);
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['--no-optional-locks', '-C', abs, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { windowsHide: true },
    );
    const commonDir = await realpath(stdout.trim()).catch(() => stdout.trim());
    return {
      isGit: true,
      repoCommonDir: commonDir,
      repoKeyHash: createHash('sha256').update(commonDir.toLowerCase()).digest('hex').slice(0, 16),
    };
  } catch {
    return {
      isGit: false,
      repoCommonDir: abs,
      repoKeyHash: createHash('sha256').update(abs.toLowerCase()).digest('hex').slice(0, 16),
    };
  }
}

export async function getProcessStartTime(pid: number): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`,
        ],
        { windowsHide: true, timeout: 4000 },
      );
      const val = stdout.trim();
      return val || null;
    } catch {
      return null;
    }
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
      timeout: 3000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === 'EPERM';
  }
}

export class PhysicalRepoLockManager {
  readonly locksRoot: string;

  constructor(locksRoot = join(homedir(), '.dsh-collab', 'locks')) {
    this.locksRoot = locksRoot;
  }

  private lockDir(repoKeyHash: string): string {
    return join(this.locksRoot, `${repoKeyHash}.lockdir`);
  }

  private lockFile(repoKeyHash: string): string {
    return join(this.lockDir(repoKeyHash), 'owner.json');
  }

  async readOwner(repoKeyHash: string): Promise<RepoLockRecord | null> {
    try {
      const raw = await readFile(this.lockFile(repoKeyHash), 'utf8');
      return JSON.parse(raw) as RepoLockRecord;
    } catch {
      return null;
    }
  }

  async acquire(input: {
    repoKeyHash: string;
    repoCommonDir: string;
    ownerId: string;
    runId: string;
  }): Promise<RepoLockRecord> {
    await mkdir(this.locksRoot, { recursive: true });
    const dir = this.lockDir(input.repoKeyHash);
    const startTime = await getProcessStartTime(process.pid);
    const tryMkdir = async (epoch: number): Promise<RepoLockRecord> => {
      await mkdir(dir); // atomic on NTFS & POSIX
      const rec: RepoLockRecord = {
        ownerId: input.ownerId,
        epoch,
        host: hostname(),
        pid: process.pid,
        processStartTime: startTime,
        runId: input.runId,
        repoCommonDir: input.repoCommonDir,
        acquiredAt: new Date().toISOString(),
      };
      await writeFile(this.lockFile(input.repoKeyHash), JSON.stringify(rec, null, 2), 'utf8');
      return rec;
    };

    try {
      return await tryMkdir(1);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      // Inspect existing lock owner before deciding whether stale recovery is safe
      const existing = await this.readOwner(input.repoKeyHash);
      if (!existing) {
        throw new Error(`REPO_LOCK_BUSY: 仓库锁目录存在但无所有者记录 (${dir})，拒绝并发接管`, { cause: err });
      }
      if (existing.host === hostname() && isPidAlive(existing.pid)) {
        const currentStart = await getProcessStartTime(existing.pid);
        if (
          existing.processStartTime === null ||
          currentStart === null ||
          existing.processStartTime === currentStart
        ) {
          throw new Error(
            `REPO_LOCK_BUSY: 物理仓库已有活动运行 (${existing.runId}，PID ${existing.pid})，请等待其完成或停止后再发起新运行`,
            { cause: err },
          );
        }
      }
      if (existing.host !== hostname()) {
        throw new Error(
          `REPO_LOCK_BUSY: 物理仓库被另一主机 (${existing.host}) 持有 (${existing.runId})`,
          { cause: err },
        );
      }
      // Confirmed dead owner on same host -> clean stale dir and re-acquire with incremented epoch
      await rm(dir, { recursive: true, force: true });
      return tryMkdir(existing.epoch + 1);
    }
  }

  async release(repoKeyHash: string, ownerId: string, epoch: number): Promise<void> {
    const existing = await this.readOwner(repoKeyHash);
    if (!existing) return;
    if (existing.ownerId !== ownerId || existing.epoch !== epoch) return;
    await rm(this.lockDir(repoKeyHash), { recursive: true, force: true });
  }
}
