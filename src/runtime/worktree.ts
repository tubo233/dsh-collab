import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import type { FileChangeRecord } from './verify.js';

const execFileAsync = promisify(execFile);

export type DirtyWorkspacePolicy = 'commit' | 'stash' | 'bring-along';

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['--no-optional-locks', '-C', cwd, ...args], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
  return stdout;
}

export async function isGitRepository(dir: string): Promise<boolean> {
  try {
    await git(dir, ['rev-parse', '--is-inside-work-tree']);
    return true;
  } catch {
    return false;
  }
}

export async function ensureInfoExclude(repoPath: string): Promise<void> {
  const excludeRel = (await git(repoPath, ['rev-parse', '--git-path', 'info/exclude'])).trim();
  const excludePath = resolve(repoPath, excludeRel);
  await mkdir(dirname(excludePath), { recursive: true });
  const existing = await readFile(excludePath, 'utf8').catch(() => '');
  const lines = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const additions: string[] = [];
  if (!lines.has('.collab-node/')) additions.push('.collab-node/');
  if (!lines.has('.collab/')) additions.push('.collab/');
  if (additions.length > 0) {
    const sepChar = existing === '' || existing.endsWith('\n') ? '' : '\n';
    await writeFile(excludePath, existing + sepChar + additions.join('\n') + '\n', 'utf8');
  }
}

export async function getRepoStatusPorcelain(repoPath: string): Promise<string> {
  return git(repoPath, ['status', '--porcelain=v2', '-z']);
}

export async function initializeIntegrationBranch(input: {
  repoPath: string;
  integrationBranch: string;
  dirtyPolicy?: DirtyWorkspacePolicy;
}): Promise<{ baseOid: string; broughtAlongDirty: boolean }> {
  const status = await getRepoStatusPorcelain(input.repoPath);
  const headOid = (await git(input.repoPath, ['rev-parse', 'HEAD'])).trim();

  if (status.trim() !== '') {
    const policy = input.dirtyPolicy;
    if (!policy) {
      throw new Error('DIRTY_WORKSPACE: 工作区有未提交改动，请选择 先提交 / 先暂存 / 带入集成分支');
    }
    if (policy === 'stash') {
      await git(input.repoPath, ['stash', 'push', '-u', '-m', `dsh-collab auto-stash before ${input.integrationBranch}`]);
    } else if (policy === 'commit') {
      await git(input.repoPath, ['add', '-A']);
      await git(input.repoPath, ['commit', '-m', `chore: snapshot before ${input.integrationBranch}`]);
    } else if (policy === 'bring-along') {
      // Snapshot dirty working tree onto integration branch ONLY without touching user branch or working tree!
      const tempIdx = join(input.repoPath, '.git', `dsh-collab-tmp-idx-${Date.now()}`);
      try {
        const env = { ...process.env, GIT_INDEX_FILE: tempIdx };
        await execFileAsync('git', ['--no-optional-locks', '-C', input.repoPath, 'read-tree', headOid], { env, windowsHide: true });
        await execFileAsync('git', ['--no-optional-locks', '-C', input.repoPath, 'add', '-A'], { env, windowsHide: true });
        const treeOid = (
          await execFileAsync('git', ['--no-optional-locks', '-C', input.repoPath, 'write-tree'], { env, windowsHide: true })
        ).stdout.trim();
        const commitOid = (
          await execFileAsync(
            'git',
            ['--no-optional-locks', '-C', input.repoPath, 'commit-tree', treeOid, '-p', headOid, '-m', 'chore(collab): snapshot dirty working tree'],
            { windowsHide: true },
          )
        ).stdout.trim();
        await git(input.repoPath, ['update-ref', `refs/heads/${input.integrationBranch}`, commitOid]);
        return { baseOid: commitOid, broughtAlongDirty: true };
      } finally {
        await rm(tempIdx, { force: true }).catch(() => {});
      }
    }
  }

  const finalHead = (await git(input.repoPath, ['rev-parse', 'HEAD'])).trim();
  await git(input.repoPath, ['update-ref', `refs/heads/${input.integrationBranch}`, finalHead]);
  return { baseOid: finalHead, broughtAlongDirty: false };
}

export async function isBranchCheckedOutAnywhere(repoPath: string, branchName: string): Promise<boolean> {
  const out = await git(repoPath, ['worktree', 'list', '--porcelain']);
  const targetRef = `refs/heads/${branchName}`;
  return out.split(/\r?\n/).some((line) => line.trim() === `branch ${targetRef}`);
}

export interface ProvisionedWorktree {
  worktreePath: string;
  realWorktreePath: string;
  attemptBranch: string;
  sentinelPath: string;
}

export async function provisionStepWorktree(input: {
  repoPath: string;
  runId: string;
  nodeId: string;
  attemptId: string;
  baseOid: string;
  briefMarkdown: string;
  worktreesRoot?: string;
}): Promise<ProvisionedWorktree> {
  // Refuse if .collab-node is already tracked in base commit
  const trackedCollabNode = await git(input.repoPath, ['ls-tree', '-r', '--name-only', input.baseOid, '--', '.collab-node']).catch(() => '');
  if (trackedCollabNode.trim() !== '') {
    throw new Error('RESERVED_PATH_TRACKED: 仓库已跟踪保留目录 .collab-node/，请先清理后再运行协作');
  }

  await ensureInfoExclude(input.repoPath);
  const root = input.worktreesRoot ?? join(homedir(), '.dsh-collab', 'worktrees');
  const wtPath = join(root, input.runId, input.attemptId);
  await mkdir(dirname(wtPath), { recursive: true });
  const attemptBranch = `collab-tmp/${input.runId}/${input.attemptId}`;

  await git(input.repoPath, ['worktree', 'add', '-B', attemptBranch, wtPath, input.baseOid]);
  const realWorktreePath = await realpath(wtPath);

  const collabNodeDir = join(realWorktreePath, '.collab-node');
  await mkdir(collabNodeDir, { recursive: true });
  const sentinelPath = join(collabNodeDir, 'worktree-sentinel.json');
  await writeFile(
    sentinelPath,
    JSON.stringify({
      runId: input.runId,
      nodeId: input.nodeId,
      attemptId: input.attemptId,
      realWorktreePath,
      baseOid: input.baseOid,
    }),
    'utf8',
  );
  await writeFile(join(collabNodeDir, 'brief.md'), input.briefMarkdown, 'utf8');
  await writeFile(
    join(collabNodeDir, 'baseline-manifest.json'),
    JSON.stringify({ baseOid: input.baseOid, generatedAt: new Date().toISOString() }),
    'utf8',
  );

  return {
    worktreePath: wtPath,
    realWorktreePath,
    attemptBranch,
    sentinelPath,
  };
}

/**
 * Checks every directory/file inside worktree for symlink or Windows junction escapes
 * whose realpath leaves `realWorktreePath`.
 */
export async function findEscapingLinks(realWorktreePath: string): Promise<string[]> {
  const escapes: string[] = [];
  const rootNorm = await realpath(realWorktreePath);

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      const st = await lstat(full);
      if (st.isSymbolicLink()) {
        const target = await realpath(full).catch(() => null);
        if (!target) {
          escapes.push(relative(rootNorm, full));
          continue;
        }
        const rel = relative(rootNorm, target);
        if (rel === '..' || rel.startsWith(`..${sep}`)) {
          escapes.push(relative(rootNorm, full));
        }
      } else if (entry.isDirectory()) {
        await walk(full);
      }
    }
  }

  await walk(rootNorm);
  return escapes;
}

export async function collectWorktreeChanges(worktreePath: string): Promise<FileChangeRecord[]> {
  // Use -uall and -z without relying on .gitignore hiding .collab-node if tampered
  const out = await git(worktreePath, ['status', '--porcelain=v1', '-z', '-uall']);
  const tokens = out.split('\0').filter((t) => t.length > 0);
  const changes: FileChangeRecord[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const code = tok.slice(0, 2);
    const path = tok.slice(3);
    if (code.startsWith('R') || code.startsWith('C')) {
      const oldPath = tokens[i + 1];
      i += 1;
      changes.push({ path, oldPath, status: 'renamed' });
    } else if (code === '??') {
      changes.push({ path, status: 'untracked' });
    } else if (code.includes('D')) {
      changes.push({ path, status: 'deleted' });
    } else if (code.includes('A')) {
      changes.push({ path, status: 'added' });
    } else {
      changes.push({ path, status: 'modified' });
    }
  }
  return changes;
}

/**
 * Stages and commits candidate changes on the attempt branch while hard-excluding `.collab-node/**`.
 */
export async function commitWorktreeCandidate(input: {
  worktreePath: string;
  nodeId: string;
  attemptId: string;
}): Promise<{ candidateOid: string; changes: FileChangeRecord[] }> {
  const escapes = await findEscapingLinks(input.worktreePath);
  if (escapes.length > 0) {
    throw new Error(`LINK_ESCAPE_REJECTED: 检测到越界符号链接或目录联接: ${escapes.join(', ')}`);
  }

  // Force reset any accidental staging of .collab-node/**
  await git(input.worktreePath, ['add', '-A']);
  await git(input.worktreePath, ['reset', '-q', '--', '.collab-node']).catch(() => {});

  const stagedCheck = await git(input.worktreePath, ['diff', '--cached', '--name-only', '--', '.collab-node']).catch(() => '');
  if (stagedCheck.trim() !== '') {
    throw new Error('RESERVED_PATH_STAGED: .collab-node/** 禁止进入提交');
  }

  const changes = await collectWorktreeChanges(input.worktreePath);
  const filteredChanges = changes.filter((c) => !c.path.replace(/\\/g, '/').startsWith('.collab-node/'));

  const hasStaged = (await git(input.worktreePath, ['diff', '--cached', '--name-only'])).trim() !== '';
  if (hasStaged) {
    await git(input.worktreePath, ['commit', '-m', `collab(${input.nodeId}): attempt ${input.attemptId}`]);
  }
  const candidateOid = (await git(input.worktreePath, ['rev-parse', 'HEAD'])).trim();
  return { candidateOid, changes: filteredChanges };
}

/**
 * Merges `candidateOid` onto `expectedOldOid` inside a scheduler-private detached worktree,
 * runs `verifyMergedTree(detachedPath)`, and ONLY if verification passes publishes `refs/heads/<integrationBranch>` via CAS!
 */
export async function mergeVerifyAndPublishCAS(input: {
  repoPath: string;
  runId: string;
  integrationBranch: string;
  candidateOid: string;
  expectedOldOid: string;
  verifyMergedTree: (detachedPath: string) => Promise<{ passed: boolean; summary: string }>;
  worktreesRoot?: string;
}): Promise<{ publishedOid: string }> {
  const refName = `refs/heads/${input.integrationBranch}`;
  if (await isBranchCheckedOutAnywhere(input.repoPath, input.integrationBranch)) {
    throw new Error(`BRANCH_CHECKED_OUT: 集成分支 ${input.integrationBranch} 当前正被某个工作区检出，拒绝在其背后移动引用`);
  }

  const root = input.worktreesRoot ?? join(homedir(), '.dsh-collab', 'worktrees');
  const detachedPath = join(root, input.runId, '_integrate');
  if (existsSync(detachedPath)) {
    await git(input.repoPath, ['worktree', 'remove', '--force', detachedPath]).catch(() => {});
    await rm(detachedPath, { recursive: true, force: true }).catch(() => {});
  }
  await mkdir(dirname(detachedPath), { recursive: true });
  await git(input.repoPath, ['worktree', 'add', '--detach', detachedPath, input.expectedOldOid]);

  try {
    try {
      await git(detachedPath, ['merge', '--no-ff', '--no-edit', input.candidateOid]);
    } catch (err) {
      await git(detachedPath, ['merge', '--abort']).catch(() => {});
      throw new Error(`MERGE_CONFLICT: 合并进集成分支失败`, { cause: err });
    }

    const verifyRes = await input.verifyMergedTree(detachedPath);
    if (!verifyRes.passed) {
      throw new Error(`POST_MERGE_VERIFY_FAILED: ${verifyRes.summary}`);
    }

    const newTipOid = (await git(detachedPath, ['rev-parse', 'HEAD'])).trim();
    // Atomic CAS update-ref: fails if integration branch moved concurrently
    await git(input.repoPath, ['update-ref', refName, newTipOid, input.expectedOldOid]);
    return { publishedOid: newTipOid };
  } finally {
    await git(input.repoPath, ['worktree', 'remove', '--force', detachedPath]).catch(() => {});
    await rm(detachedPath, { recursive: true, force: true }).catch(() => {});
  }
}

export async function removeStepWorktree(repoPath: string, wt: ProvisionedWorktree): Promise<void> {
  await git(repoPath, ['worktree', 'remove', '--force', wt.worktreePath]).catch(() => {});
  await rm(wt.worktreePath, { recursive: true, force: true }).catch(() => {});
  await git(repoPath, ['branch', '-D', wt.attemptBranch]).catch(() => {});
}
