import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildCodexExecArgs, parseCodexJsonlLine, resolveCodexExecutable } from '../src/drivers/codex.ts';
import { detectProtectedPathDrift, runVerificationCommand } from '../src/runtime/verify.ts';
import {
  commitWorktreeCandidate,
  initializeIntegrationBranch,
  mergeVerifyAndPublishCAS,
  provisionStepWorktree,
  removeStepWorktree,
} from '../src/runtime/worktree.ts';

function initGit(dir: string): string {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir });
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
}

test('worktree isolation with Chinese/space paths, .collab-node exclusion, protectedPaths, and detached CAS publish', async () => {
  const baseTmp = await mkdtemp(join(tmpdir(), 'dsh-wt-测试 空格-'));
  const repoDir = join(baseTmp, '我的 项目');
  const wtRoot = join(baseTmp, '工作区 根目录');
  const outsideSecretDir = join(baseTmp, 'outside-secret');
  await mkdir(repoDir, { recursive: true });
  await mkdir(outsideSecretDir, { recursive: true });

  try {
    await writeFile(join(repoDir, 'shared.txt'), 'BASE\n', 'utf8');
    await writeFile(join(repoDir, 'package.json'), '{"name":"demo"}\n', 'utf8');
    await writeFile(join(outsideSecretDir, 'secret.txt'), 'DO_NOT_READ', 'utf8');
    const mainHead = initGit(repoDir);

    // Dirty working tree with bring-along policy leaves user branch & workspace untouched
    await writeFile(join(repoDir, 'dirty.txt'), 'USER_UNCOMMITTED\n', 'utf8');
    const { baseOid, broughtAlongDirty } = await initializeIntegrationBranch({
      repoPath: repoDir,
      integrationBranch: 'collab/run-1',
      dirtyPolicy: 'bring-along',
    });
    assert.equal(broughtAlongDirty, true);
    assert.notEqual(baseOid, mainHead);
    assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim(), mainHead);

    // Step A and Step B in separate worktrees
    const wtA = await provisionStepWorktree({
      repoPath: repoDir,
      runId: 'run-1',
      nodeId: 'step-a',
      attemptId: 'att-a1',
      baseOid,
      briefMarkdown: '# Brief A',
      worktreesRoot: wtRoot,
    });
    const wtB = await provisionStepWorktree({
      repoPath: repoDir,
      runId: 'run-1',
      nodeId: 'step-b',
      attemptId: 'att-b1',
      baseOid,
      briefMarkdown: '# Brief B',
      worktreesRoot: wtRoot,
    });

    await writeFile(join(wtA.realWorktreePath, 'shared.txt'), 'BASE\nFROM_A\n', 'utf8');
    await writeFile(join(wtA.realWorktreePath, '.collab-node', 'progress.md'), 'internal note', 'utf8');
    const candA = await commitWorktreeCandidate({
      worktreePath: wtA.realWorktreePath,
      nodeId: 'step-a',
      attemptId: 'att-a1',
    });
    assert.ok(!candA.changes.some((c) => c.path.includes('.collab-node')));

    // Publish Step A onto collab/run-1 via detached tree + CAS
    const pubA = await mergeVerifyAndPublishCAS({
      repoPath: repoDir,
      runId: 'run-1',
      integrationBranch: 'collab/run-1',
      candidateOid: candA.candidateOid,
      expectedOldOid: baseOid,
      worktreesRoot: wtRoot,
      async verifyMergedTree(detachedPath) {
        const txt = await readFile(join(detachedPath, 'shared.txt'), 'utf8');
        return { passed: txt.includes('FROM_A'), summary: 'checked A' };
      },
    });
    assert.equal(
      execFileSync('git', ['rev-parse', 'refs/heads/collab/run-1'], { cwd: repoDir, encoding: 'utf8' }).trim(),
      pubA.publishedOid,
    );

    // Step B modifies file such that B passes alone, but fails when merged with A -> collab/run-1 must stay at pubA!
    await writeFile(join(wtB.realWorktreePath, 'feature-b.txt'), 'B_ONLY_PASSES\n', 'utf8');
    const candB = await commitWorktreeCandidate({
      worktreePath: wtB.realWorktreePath,
      nodeId: 'step-b',
      attemptId: 'att-b1',
    });

    await assert.rejects(
      () =>
        mergeVerifyAndPublishCAS({
          repoPath: repoDir,
          runId: 'run-1',
          integrationBranch: 'collab/run-1',
          candidateOid: candB.candidateOid,
          expectedOldOid: pubA.publishedOid,
          worktreesRoot: wtRoot,
          async verifyMergedTree() {
            return { passed: false, summary: 'combined integration check failed' };
          },
        }),
      /POST_MERGE_VERIFY_FAILED/,
    );
    // Critical invariant: integration branch tip remains untouched at pubA!
    assert.equal(
      execFileSync('git', ['rev-parse', 'refs/heads/collab/run-1'], { cwd: repoDir, encoding: 'utf8' }).trim(),
      pubA.publishedOid,
    );

    // Windows junction / symlink escape check
    await symlink(outsideSecretDir, join(wtB.realWorktreePath, 'escape-link'), process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(
      () =>
        commitWorktreeCandidate({
          worktreePath: wtB.realWorktreePath,
          nodeId: 'step-b',
          attemptId: 'att-b1',
        }),
      /LINK_ESCAPE_REJECTED/,
    );

    // Protected path drift catches rename source/target & Windows casing
    const drift = detectProtectedPathDrift(
      [{ path: 'tests/renamed.test.ts', oldPath: 'PACKAGE.JSON', status: 'renamed' }],
      ['package.json', 'tests/**'],
    );
    assert.ok(drift.length >= 1);

    // Shell-free verification command runs with stripped env (no leaked API keys)
    process.env.FAKE_SECRET_DO_NOT_LEAK = 'sk-test-secret-value';
    const cmdRes = await runVerificationCommand(repoDir, {
      cmd: process.execPath,
      args: ['-e', 'process.stdout.write(process.env.FAKE_SECRET_DO_NOT_LEAK || "STRIPPED")'],
    });
    assert.equal(cmdRes.passed, true);
    assert.equal(cmdRes.stdout, 'STRIPPED');
    delete process.env.FAKE_SECRET_DO_NOT_LEAK;

    await removeStepWorktree(repoDir, wtA);
    await removeStepWorktree(repoDir, wtB);
  } finally {
    await rm(baseTmp, { recursive: true, force: true });
  }
});

test('codex driver args omit --add-dir mainRepo, resolve local binary, and parse JSONL stream', async () => {
  const args = buildCodexExecArgs(
    {
      attemptId: 'att-1',
      runId: 'run-1',
      nodeId: 'n1',
      route: { agent: 'codex', provider: 'default', model: 'gpt-6.2-astra', effort: 'high' },
      cwd: 'C:\\wt\\step-1',
      permission: 'workspace-write',
      briefPath: 'C:\\wt\\step-1\\.collab-node\\brief.md',
      promptText: 'Fix bug',
    },
    'C:\\wt\\step-1\\.collab-node\\last.md',
  );
  assert.ok(!args.includes('--add-dir'));
  assert.ok(args.includes('workspace-write'));
  assert.ok(args.includes('model_reasoning_effort=high'));

  const parsed = parseCodexJsonlLine(
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 80, output_tokens: 20 } }),
  );
  assert.equal(parsed[0]?.kind, 'usage');

  // Probe local codex presence without calling any LLM
  const resolved = await resolveCodexExecutable();
  assert.ok(resolved === null || typeof resolved.cmd === 'string');
});
