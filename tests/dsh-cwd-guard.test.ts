import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DshSubagentDriver, verifyDshSubagentBoundary } from '../src/drivers/dsh-subagent.ts';
import { provisionStepWorktree, removeStepWorktree } from '../src/runtime/worktree.ts';
import type { DshAgent, DshHostContext } from '../src/types/dsh-host.ts';

function initRepo(dir: string): string {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], { cwd: dir });
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
}

test('DSH subagent cold-resume cwd fallback guard pauses before touching parent repo sentinel', async () => {
  const parentRepo = await mkdtemp(join(tmpdir(), 'dsh-guard-parent-'));
  const wtRoot = await mkdtemp(join(tmpdir(), 'dsh-guard-wts-'));
  try {
    await writeFile(join(parentRepo, 'sentinel.txt'), 'PARENT_ORIGINAL_UNTOUCHED', 'utf8');
    const baseOid = initRepo(parentRepo);
    execFileSync('git', ['add', 'sentinel.txt'], { cwd: parentRepo });
    execFileSync('git', ['commit', '-m', 'add sentinel'], { cwd: parentRepo });
    const headOid = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: parentRepo, encoding: 'utf8' }).trim();

    const wt = await provisionStepWorktree({
      repoPath: parentRepo,
      runId: 'run-guard-1',
      nodeId: 'step-a',
      attemptId: 'att-guard-1',
      baseOid: headOid || baseOid,
      briefMarkdown: '# Brief',
      worktreesRoot: wtRoot,
    });
    await writeFile(join(wt.realWorktreePath, 'sentinel.txt'), 'WORKTREE_A_VALUE', 'utf8');

    let effectiveDir = wt.realWorktreePath;
    const preStepListeners: Array<(payload: { agent?: DshAgent }, next: () => unknown) => unknown> = [];
    let fallbackReason = '';
    let childToolExecuted = false;

    const fakeChild: DshAgent = {
      id: 'dsh-w-att-guard-1',
      status: 'running',
      session: { id: 'dsh-w-att-guard-1', header: { id: 'dsh-w-att-guard-1', cwd: parentRepo } },
      ctx: {} as DshHostContext,
      steer() {},
      followup() {},
      async whenIdle() {},
    };

    const mockCtx: DshHostContext = {
      effect(cb) {
        const d = cb();
        return typeof d === 'function' ? d : () => {};
      },
      on(ev, listener) {
        if (ev === 'agent/pre-step') preStepListeners.push(listener);
        return () => {};
      },
      inject() {
        return () => {};
      },
      get() {
        return undefined;
      },
      logger: { info() {}, warn() {}, error() {} },
      tools: { register: () => () => {}, restrict: () => () => {} },
      systemPrompt: { section: () => () => {} },
      agents: {
        get: (id) => (id === 'cap-1' ? fakeChild : undefined),
        list: () => [fakeChild],
      },
      subagents: {
        async startActivation(spec) {
          return {
            childId: spec.childId ?? 'dsh-w-att-guard-1',
            result: new Promise(() => {
              // stay pending while we invoke pre-step
            }),
            dispose() {},
          };
        },
      },
    };

    const driver = new DshSubagentDriver(() => mockCtx, {
      getEffectiveCwd: () => effectiveDir,
    });
    driver.installSetupGuard(mockCtx, ['collab_propose_plan']);

    const session = await driver.start(
      {
        attemptId: 'att-guard-1',
        runId: 'run-guard-1',
        nodeId: 'step-a',
        route: { agent: 'dsh', provider: 'wb2api', model: 'cn:deepseek-v4.1-flash', effort: null },
        cwd: wt.realWorktreePath,
        permission: 'workspace-write',
        briefPath: join(wt.realWorktreePath, '.collab-node', 'brief.md'),
        promptText: 'Edit sentinel.txt',
        captainSessionId: 'cap-1',
        reservedSessionId: 'dsh-w-att-guard-1',
      },
      new AbortController().signal,
    );

    // 1) Normal pre-step passes while worktree and effectiveCwd match
    const normalOutcome = preStepListeners[0]!({ agent: fakeChild }, () => 'ALLOWED');
    assert.equal(normalOutcome, 'ALLOWED');

    // 2) Remove worktree BEFORE cold resume & simulate dsh-working-directory falling back to parentRepo
    await removeStepWorktree(parentRepo, wt);
    await mkdir(wt.realWorktreePath, { recursive: true }).catch(() => {});
    await rm(wt.realWorktreePath, { recursive: true, force: true });
    effectiveDir = parentRepo;

    const resumeOutcome = preStepListeners[0]!({ agent: fakeChild }, () => {
      childToolExecuted = true;
      return 'ALLOWED';
    }) as { kind?: string };

    assert.equal(resumeOutcome?.kind, 'reject');
    assert.equal(childToolExecuted, false);

    // Direct boundary check also rejects
    const directCheck = verifyDshSubagentBoundary(
      fakeChild,
      {
        attemptId: 'att-guard-1',
        nodeId: 'step-a',
        realWorktreePath: wt.realWorktreePath,
        readOnly: false,
        onCwdFallbackDetected: (r) => {
          fallbackReason = r;
        },
      },
      () => parentRepo,
    );
    assert.equal(directCheck.ok, false);
    assert.ok(directCheck.reason?.includes('WORKTREE_MISSING'));
    assert.equal(fallbackReason, '');

    // Parent sentinel remains completely untouched
    const parentContent = await readFile(join(parentRepo, 'sentinel.txt'), 'utf8');
    assert.equal(parentContent, 'PARENT_ORIGINAL_UNTOUCHED');

    await session.dispose();
  } finally {
    await rm(parentRepo, { recursive: true, force: true });
    await rm(wtRoot, { recursive: true, force: true });
  }
});
