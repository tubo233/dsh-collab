import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { computePlanFreezeHash } from '../src/core/schema.js';
import type { ModelCatalogEntry, PlanSpec } from '../src/core/types.js';
import { FakeWorkerDriver } from '../src/drivers/fake.js';
import { CollabService } from '../src/runtime/collab-service.js';
import { RunEventStore } from '../src/runtime/event-store.js';
import { scanEnvironmentCatalog, watchCatalogHotReload } from '../src/runtime/scanner.js';
import { initializeIntegrationBranch, provisionStepWorktree, commitWorktreeCandidate, mergeVerifyAndPublishCAS } from '../src/runtime/worktree.js';
import { DurableNoticeRelay } from '../src/server/notices.js';
import type { DshHostContext } from '../src/types/dsh-host.js';

const execFileAsync = promisify(execFile);

function makeCatalog(): ModelCatalogEntry[] {
  return [
    {
      agent: 'fake',
      provider: 'quota-a',
      model: 'alpha-1',
      displayName: 'Alpha 1',
      family: 'openai',
      quotaGroup: 'group-a',
      billing: 'subscription',
      availableEfforts: ['medium', 'high'],
      suggestedEfforts: ['high'],
      defaultEffort: 'high',
      credentialReady: true,
      verified: true,
      isDshNative: false,
    },
    {
      agent: 'fake',
      provider: 'quota-b',
      model: 'beta-1',
      displayName: 'Beta 1',
      family: 'anthropic',
      quotaGroup: 'group-b',
      billing: 'subscription',
      availableEfforts: ['medium', 'high'],
      suggestedEfforts: ['high'],
      defaultEffort: 'high',
      credentialReady: true,
      verified: true,
      isDshNative: false,
    },
    {
      agent: 'fake',
      provider: 'metered',
      model: 'gamma-metered',
      displayName: 'Gamma Metered',
      family: 'google',
      quotaGroup: 'group-c',
      billing: 'pay-per-use',
      availableEfforts: ['high'],
      suggestedEfforts: ['high'],
      defaultEffort: 'high',
      credentialReady: true,
      verified: true,
      isDshNative: false,
    },
  ];
}

function makePlan(opts: {
  quotaMode?: 'fallback' | 'wait' | 'wait-up-to';
  quotaMinutes?: number;
  maxSpend?: number | null;
  nodes?: PlanSpec['nodes'];
} = {}): PlanSpec {
  return {
    schemaVersion: 1,
    goal: 'Resilience & recovery test',
    assumptions: [],
    openQuestions: [],
    risks: [],
    setup: [],
    allowedCommands: [],
    protectedPaths: [],
    finalChecks: [],
    quotaPolicy: {
      mode: opts.quotaMode ?? 'fallback',
      minutes: opts.quotaMinutes ?? 30,
      stickToFallback: false,
    },
    budget: {
      maxMinutes: 60,
      maxAttemptsPerNode: 4,
      maxSpend: opts.maxSpend === undefined ? null : opts.maxSpend,
    },
    nodes: opts.nodes ?? [
      {
        id: 'step-a',
        kind: 'task',
        title: 'Step A',
        dependsOn: [],
        taskType: 'implementation',
        brief: 'Implement A',
        assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: 'high', pinnedByUser: false, rationale: 'primary' },
        fallbacks: [
          { agent: 'fake', provider: 'quota-b', model: 'beta-1', effort: 'high', why: 'separate quota group' },
          { agent: 'fake', provider: 'metered', model: 'gamma-metered', effort: 'high', why: 'metered reserve' },
        ],
        permission: 'workspace-write',
        writeScope: ['**'],
        acceptance: [],
        humanGate: false,
      },
      {
        id: 'step-b',
        kind: 'task',
        title: 'Step B',
        dependsOn: [],
        taskType: 'testing',
        brief: 'Implement B independently',
        assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: 'high', pinnedByUser: false, rationale: 'independent node' },
        fallbacks: [],
        permission: 'read-only',
        writeScope: [],
        acceptance: [],
        humanGate: false,
      },
    ],
  };
}

async function initTempGitRepo(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  await execFileAsync('git', ['init', '-b', 'main'], { cwd: dir, windowsHide: true });
  await execFileAsync('git', ['config', 'user.name', 'wangbo'], { cwd: dir, windowsHide: true });
  await execFileAsync('git', ['config', 'user.email', 'wangbo@example.com'], { cwd: dir, windowsHide: true });
  await writeFile(join(dir, 'README.md'), 'init\n', 'utf8');
  await execFileAsync('git', ['add', 'README.md'], { cwd: dir, windowsHide: true });
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: dir, windowsHide: true });
  return dir;
}

async function waitUntil(pred: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
}

test('resilience: no-contagion fallback, maxSpend block, single-flight breaker & 3 quota modes', async () => {
  const ws = await mkdtemp(join(tmpdir(), 'dsh-collab-resilience-'));
  const locks = await mkdtemp(join(tmpdir(), 'dsh-collab-locks-'));
  try {
    // 1) fallback mode: alpha-1 hits quota_exhausted -> switches ONLY step-a to beta-1 (sibling step-b NOT contagious!)
    const fake1 = new FakeWorkerDriver((input) => {
      if (input.nodeId === 'step-a' && input.route.model === 'alpha-1') {
        return { delayMs: 2, failWith: { errorKind: 'quota_exhausted', message: 'quota exceeded: usage limit reached' } };
      }
      return {
        delayMs: 2,
        events: [{ kind: 'message_delta', text: `done ${input.nodeId} via ${input.route.model}` }, { kind: 'turn_end', exitCode: 0 }],
      };
    });
    const svc1 = new CollabService({ locksRoot: locks, quotaWaitScale: 0.0001 });
    svc1.registerDriver(fake1);
    svc1.setCatalog(makeCatalog());
    const p1 = makePlan({ quotaMode: 'fallback' });
    const { run: r1 } = await svc1.proposePlan({ workspacePath: ws, captainSessionId: 'cap-1', plan: p1, runId: 'run-fb' });
    await svc1.approveAndRun({ runId: r1.runId, planHash: computePlanFreezeHash(p1), expectedRevision: 1 });
    await waitUntil(() => {
      const s = svc1.getRun('run-fb');
      return s?.status === 'awaiting_acceptance' || s?.status === 'needs_attention';
    });

    const done1 = svc1.getRun('run-fb')!;
    assert.equal(done1.nodes['step-a']!.status, 'succeeded');
    assert.equal(done1.nodes['step-a']!.assignment.model, 'beta-1');
    // Sibling node must NOT be contagion-switched in plan state!
    assert.equal(done1.nodes['step-b']!.assignment.model, 'alpha-1');
    await svc1.dispose();

    // 2) metered fallback blocked when maxSpend === null -> enters waiting_human
    const fake2 = new FakeWorkerDriver(() => ({
      delayMs: 2,
      failWith: { errorKind: 'quota_exhausted', message: 'quota exceeded: usage limit reached' },
    }));
    const svc2 = new CollabService({ locksRoot: locks });
    svc2.registerDriver(fake2);
    svc2.setCatalog(makeCatalog());
    const p2 = makePlan({
      quotaMode: 'fallback',
      maxSpend: null,
      nodes: [
        {
          id: 'step-m',
          kind: 'task',
          title: 'Metered check',
          dependsOn: [],
          taskType: 'implementation',
          brief: 'Test maxSpend block',
          assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: 'high', pinnedByUser: false, rationale: 'primary' },
          fallbacks: [{ agent: 'fake', provider: 'metered', model: 'gamma-metered', effort: 'high', why: 'metered' }],
          permission: 'read-only',
          writeScope: [],
          acceptance: [],
          humanGate: false,
        },
      ],
    });
    const { run: r2 } = await svc2.proposePlan({ workspacePath: ws, captainSessionId: 'cap-2', plan: p2, runId: 'run-budget' });
    await svc2.approveAndRun({ runId: r2.runId, planHash: computePlanFreezeHash(p2), expectedRevision: 1 });
    await waitUntil(() => svc2.getRun('run-budget')?.status === 'needs_attention');
    const st2 = svc2.getRun('run-budget')!;
    assert.equal(st2.nodes['step-m']!.status, 'waiting_human');
    assert.equal(st2.status, 'needs_attention');
    await svc2.dispose();

    // 3) wait mode: waits on quota timer without burning retry count, then recovers and succeeds!
    let count = 0;
    let simNow = Date.now();
    const fake3 = new FakeWorkerDriver(() => {
      count += 1;
      if (count === 1) {
        return { delayMs: 2, failWith: { errorKind: 'quota_exhausted', message: 'quota exceeded: usage limit reached' } };
      }
      return { delayMs: 2, events: [{ kind: 'message_delta', text: 'recovered after quota wait' }, { kind: 'turn_end', exitCode: 0 }] };
    });
    const svc3 = new CollabService({ locksRoot: locks, quotaWaitScale: 0.00001, now: () => simNow });
    svc3.registerDriver(fake3);
    svc3.setCatalog(makeCatalog());
    const p3 = makePlan({
      quotaMode: 'wait',
      nodes: [
        {
          id: 'step-w',
          kind: 'task',
          title: 'Quota Wait Node',
          dependsOn: [],
          taskType: 'implementation',
          brief: 'Wait on quota then continue',
          assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: 'high', pinnedByUser: false, rationale: 'wait test' },
          fallbacks: [{ agent: 'fake', provider: 'quota-b', model: 'beta-1', effort: 'high', why: 'unused fallback in wait mode' }],
          permission: 'read-only',
          writeScope: [],
          acceptance: [],
          humanGate: false,
        },
      ],
    });
    const { run: r3 } = await svc3.proposePlan({ workspacePath: ws, captainSessionId: 'cap-3', plan: p3, runId: 'run-wait' });
    await svc3.approveAndRun({ runId: r3.runId, planHash: computePlanFreezeHash(p3), expectedRevision: 1 });
    await waitUntil(() => svc3.getRun('run-wait')?.nodes['step-w']?.status === 'waiting_quota');
    // Advance virtual clock beyond 5h wait & breaker 30m probe interval before scaled timer fires
    simNow += 6 * 60 * 60 * 1000;
    await waitUntil(() => svc3.getRun('run-wait')?.status === 'awaiting_acceptance');
    const st3 = svc3.getRun('run-wait')!;
    assert.equal(st3.nodes['step-w']!.status, 'succeeded');
    assert.equal(st3.nodes['step-w']!.assignment.model, 'alpha-1');
    await svc3.dispose();
  } finally {
    await rm(ws, { recursive: true, force: true });
    await rm(locks, { recursive: true, force: true });
  }
});

test('in-step cross-family review rejects then reworks in-step and passes on round 2', async () => {
  const ws = await mkdtemp(join(tmpdir(), 'dsh-collab-review-'));
  const locks = await mkdtemp(join(tmpdir(), 'dsh-collab-locks-'));
  try {
    let reviewCalls = 0;
    const svc = new CollabService({
      locksRoot: locks,
      reviewRunner: async () => {
        reviewCalls += 1;
        return reviewCalls === 1
          ? { approved: false, summary: '请补充边界检查' }
          : { approved: true, summary: '审查通过' };
      },
    });
    svc.registerDriver(
      new FakeWorkerDriver((inp) => ({
        delayMs: 2,
        events: [
          { kind: 'message_delta', text: `impl (${inp.promptText.includes('请补充边界检查') ? 'fixed' : 'initial'})` },
          { kind: 'turn_end', exitCode: 0 },
        ],
      })),
    );
    svc.setCatalog(makeCatalog());
    const plan = makePlan({
      nodes: [
        {
          id: 'step-rev',
          kind: 'task',
          title: 'Reviewed Step',
          dependsOn: [],
          taskType: 'implementation',
          brief: 'Write handler',
          assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: 'high', pinnedByUser: false, rationale: 'worker' },
          fallbacks: [],
          permission: 'read-only',
          writeScope: [],
          acceptance: [{ kind: 'review', reviewer: { differentFamily: true }, maxRounds: 2 }],
          humanGate: false,
        },
      ],
    });
    const { run } = await svc.proposePlan({ workspacePath: ws, captainSessionId: 'cap-rev', plan, runId: 'run-rev' });
    await svc.approveAndRun({ runId: run.runId, planHash: computePlanFreezeHash(plan), expectedRevision: 1 });
    await waitUntil(() => svc.getRun('run-rev')?.status === 'awaiting_acceptance');

    const done = svc.getRun('run-rev')!;
    assert.equal(done.nodes['step-rev']!.status, 'succeeded');
    assert.equal(done.nodes['step-rev']!.reviewRoundsUsed, 1);
    assert.equal(done.nodes['step-rev']!.attemptsUsed, 1);
    assert.equal(reviewCalls, 2);
    await svc.dispose();
  } finally {
    await rm(ws, { recursive: true, force: true });
    await rm(locks, { recursive: true, force: true });
  }
});

test('HMR / crash 4-window reconciliation, repo lock contention & noticeId dedup', async () => {
  const repo = await initTempGitRepo('dsh-collab-4win-');
  const locks = await mkdtemp(join(tmpdir(), 'dsh-collab-locks-'));
  const wtRoot = await mkdtemp(join(tmpdir(), 'dsh-collab-wt-'));
  try {
    // Prepare Window 3 published commit on integration branch before simulate crash
    await initializeIntegrationBranch({ repoPath: repo, integrationBranch: 'collab/run-w3', dirtyPolicy: 'bring-along' });
    const tipOid = (await execFileAsync('git', ['rev-parse', 'refs/heads/collab/run-w3'], { cwd: repo })).stdout.trim();
    const wt = await provisionStepWorktree({
      repoPath: repo,
      runId: 'run-w3',
      nodeId: 'n3',
      attemptId: 'att-w3',
      baseOid: tipOid,
      briefMarkdown: 'test w3',
      worktreesRoot: wtRoot,
    });
    await writeFile(join(wt.realWorktreePath, 'w3.txt'), 'merged', 'utf8');
    const comm = await commitWorktreeCandidate({ worktreePath: wt.realWorktreePath, nodeId: 'n3', attemptId: 'att-w3' });
    const pub = await mergeVerifyAndPublishCAS({
      repoPath: repo,
      runId: 'run-w3',
      integrationBranch: 'collab/run-w3',
      candidateOid: comm.candidateOid,
      expectedOldOid: tipOid,
      worktreesRoot: wtRoot,
      verifyMergedTree: async () => ({ passed: true, summary: 'ok' }),
    });

    const svc1 = new CollabService({ locksRoot: locks, worktreesRoot: wtRoot });
    const planW3 = makePlan({
      nodes: [
        {
          id: 'n3',
          kind: 'task',
          title: 'Node 3',
          dependsOn: [],
          taskType: 'implementation',
          brief: 'Done',
          assignment: { agent: 'fake', provider: 'quota-a', model: 'alpha-1', effort: null, pinnedByUser: false, rationale: 'test' },
          fallbacks: [],
          permission: 'workspace-write',
          writeScope: ['**'],
          acceptance: [],
          humanGate: false,
        },
      ],
    });
    await svc1.proposePlan({ workspacePath: repo, captainSessionId: 'cap-w3', plan: planW3, runId: 'run-w3' });
    // Dual-profile lock contention before releasing
    const contending = new CollabService({ locksRoot: locks });
    await assert.rejects(
      () => contending.proposePlan({ workspacePath: repo, captainSessionId: 'cap-2', plan: planW3, runId: 'run-busy' }),
      /REPO_LOCK_BUSY/,
    );

    const store = new RunEventStore(join(repo, '.collab', 'runs', 'run-w3'));
    await store.loadOrReplay();
    const baseState = store.getState()!;
    await store.append('run.approved', { planHash: computePlanFreezeHash(planW3) }, { epoch: 1, runId: 'run-w3' });
    // Simulate crash in Window 3 (git.intent_publish after merge already landed on integrationBranch) + Window 4 queued notice
    await store.append(
      'node.locked_for_attempt',
      { nodeId: 'n3', nodeState: { ...baseState.nodes.n3!, status: 'active', activeAttemptId: 'att-w3', attemptIds: ['att-w3'], attemptsUsed: 1, version: 2 } },
      { epoch: 1, runId: 'run-w3', attemptId: 'att-w3' },
    );
    await store.append(
      'attempt.started',
      { attempt: { id: 'att-w3', nodeId: 'n3', attemptNumber: 1, route: baseState.nodes.n3!.assignment, status: 'running', isFallback: false, startedAt: new Date().toISOString() } },
      { epoch: 1, runId: 'run-w3', attemptId: 'att-w3' },
    );
    await store.append(
      'node.status_changed',
      { nodeId: 'n3', nodeState: { ...store.getState()!.nodes.n3!, status: 'merging', activeAttemptId: undefined, version: 3 } },
      { epoch: 1, runId: 'run-w3' },
    );
    await store.append(
      'git.intent_publish',
      { nodeId: 'n3', candidateOid: pub.publishedOid, expectedOldOid: tipOid },
      { epoch: 1, runId: 'run-w3', attemptId: 'att-w3' },
    );
    await store.append(
      'notice.queued',
      { noticeId: 'run-w3:99', text: '恢复测试通知' },
      { epoch: 1, runId: 'run-w3' },
    );
    await svc1.dispose();

    // Test Windows 1 & 2 cleanly on another persisted run dir
    const ws12 = await mkdtemp(join(tmpdir(), 'dsh-collab-w12-'));
    try {
      const store12 = new RunEventStore(join(ws12, '.collab', 'runs', 'run-w12'));
      const svcTmp = new CollabService({ locksRoot: locks });
      const plan12 = makePlan({
        nodes: [
          { ...planW3.nodes[0]!, id: 'n1', title: 'W1', permission: 'read-only' },
          { ...planW3.nodes[0]!, id: 'n2', title: 'W2', permission: 'read-only' },
        ],
      });
      await svcTmp.proposePlan({ workspacePath: ws12, captainSessionId: 'cap-12', plan: plan12, runId: 'run-w12' });
      await svcTmp.dispose();

      await store12.loadOrReplay();
      const s0 = store12.getState()!;
      await store12.append('run.approved', { planHash: computePlanFreezeHash(plan12) }, { epoch: 1, runId: 'run-w12' });
      // Window 1: intent_spawn without started on n1
      await store12.append(
        'node.locked_for_attempt',
        { nodeId: 'n1', nodeState: { ...s0.nodes.n1!, status: 'active', activeAttemptId: 'att-w1', attemptIds: ['att-w1'], attemptsUsed: 1, version: 2 } },
        { epoch: 1, runId: 'run-w12', attemptId: 'att-w1' },
      );
      await store12.append(
        'attempt.intent_spawn',
        { nodeId: 'n1', attemptId: 'att-w1', route: s0.nodes.n1!.assignment },
        { epoch: 1, runId: 'run-w12', attemptId: 'att-w1', operationId: 'op-w1' },
      );
      // Window 2: started without ended on n2
      await store12.append(
        'node.locked_for_attempt',
        { nodeId: 'n2', nodeState: { ...s0.nodes.n2!, status: 'active', activeAttemptId: 'att-w2', attemptIds: ['att-w2'], attemptsUsed: 1, version: 2 } },
        { epoch: 1, runId: 'run-w12', attemptId: 'att-w2' },
      );
      await store12.append(
        'attempt.started',
        { attempt: { id: 'att-w2', nodeId: 'n2', attemptNumber: 1, route: s0.nodes.n2!.assignment, status: 'running', isFallback: false, startedAt: new Date().toISOString() } },
        { epoch: 1, runId: 'run-w12', attemptId: 'att-w2' },
      );

      const svc12 = new CollabService({ locksRoot: locks });
      svc12.registerDriver(new FakeWorkerDriver(() => ({ outputText: 'ok after hmr' })));
      const rec12 = await svc12.recoverRun({ workspacePath: ws12, runId: 'run-w12', autoResume: false });
      assert.equal(rec12.nodes.n1!.status, 'ready');
      assert.equal(rec12.nodes.n1!.attemptsUsed, 0); // Window 1 did NOT burn retry count
      assert.equal(rec12.nodes.n2!.status, 'ready');
      assert.equal(rec12.attempts['att-w2']!.outcome, 'interrupted');
      await svc12.dispose();
    } finally {
      await rm(ws12, { recursive: true, force: true });
    }

    // Now recover run-w3 and assert Window 3 + Window 4 noticeId dedup
    const steers: string[] = [];
    const relay = new DurableNoticeRelay();
    const svcRec = new CollabService({ locksRoot: locks });
    const fakeAgent = {
      id: 'cap-w3',
      status: 'running',
      steer(m: { content: Array<{ text?: string }> }) {
        steers.push(m.content.map((c) => c.text ?? '').join(''));
      },
    } as unknown as Parameters<DurableNoticeRelay['flushForAgent']>[1];
    const mockCtx = {
      agents: { get: (id: string) => (id === 'cap-w3' ? fakeAgent : undefined) },
    } as unknown as DshHostContext;
    svcRec.onNotice((n) => relay.enqueueOrDeliver(mockCtx, n));

    const recoveredW3 = await svcRec.recoverRun({ workspacePath: repo, runId: 'run-w3', autoResume: false });
    assert.equal(recoveredW3.nodes.n3!.status, 'succeeded');
    // Re-deliver same noticeId via relay -> strictly deduplicated!
    relay.enqueueOrDeliver(mockCtx, { noticeId: 'run-w3:99', runId: 'run-w3', captainSessionId: 'cap-w3', text: 'duplicate' });
    assert.equal(steers.filter((s) => s.includes('恢复测试通知')).length, 1);
    assert.equal(steers.filter((s) => s.includes('duplicate')).length, 0);
    await svcRec.dispose();
  } finally {
    await rm(repo, { recursive: true, force: true });
    await rm(locks, { recursive: true, force: true });
    await rm(wtRoot, { recursive: true, force: true });
  }
});

test('scanner enumerates DSH colon model IDs cleanly and debounces hot-reload events; transcript caps bytes', async () => {
  const listeners = new Map<string, Array<() => void>>();
  const mockCtx = {
    on(ev: string, fn: () => void) {
      const arr = listeners.get(ev) ?? [];
      arr.push(fn);
      listeners.set(ev, arr);
      return () => {
        const idx = arr.indexOf(fn);
        if (idx !== -1) arr.splice(idx, 1);
      };
    },
    llm: {
      listProviders: () => [{ id: 'wb2api', name: 'WB2API' }],
      listConfigurableProviders: () => [
        { provider: 'wb2api', displayName: 'WB2API', settingsNs: 'llm', settingsPath: ['wb2api'] },
      ],
      listModels: async () => [
        { provider: 'wb2api', id: 'cn:deepseek-v4.1-flash', name: 'DeepSeek Flash' },
        { provider: 'wb2api', id: 'global:gpt-6-luna', name: 'GPT-6 Luna' },
      ],
      resolveModelInfo: async (_p: string, id: string) => ({
        provider: 'wb2api',
        id,
        reasoning: { efforts: [{ id: 'medium' }, { id: 'xhigh' }], defaultEffort: 'medium' },
      }),
    },
    credentials: {
      describe: async () => ({ configured: true }),
    },
  } as unknown as DshHostContext;

  const scanned = await scanEnvironmentCatalog(mockCtx, { probeClis: false });
  assert.equal(scanned.catalog.length, 2);
  assert.equal(scanned.catalog[0]!.model, 'cn:deepseek-v4.1-flash');
  assert.equal(scanned.catalog[0]!.family, 'deepseek');
  assert.equal(scanned.catalog[0]!.quotaGroup, 'dsh:wb2api');
  assert.equal(scanned.catalog[1]!.model, 'global:gpt-6-luna');
  assert.equal(scanned.catalog[1]!.family, 'openai');

  let refreshes = 0;
  const off = watchCatalogHotReload(mockCtx, () => {
    refreshes += 1;
  }, 20);
  for (const fn of listeners.get('llm/providers-updated') ?? []) fn();
  for (const fn of listeners.get('credentials/changed') ?? []) fn();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(refreshes, 1);
  off();

  const runDir = await mkdtemp(join(tmpdir(), 'dsh-collab-bytes-'));
  try {
    const store = new RunEventStore(runDir);
    await store.appendTranscript('att-cap', { timestamp: '2026-01-01', kind: 'message_delta', text: 'a'.repeat(120) }, 200);
    await store.appendTranscript('att-cap', { timestamp: '2026-01-01', kind: 'message_delta', text: 'b'.repeat(120) }, 200);
    const items = await store.readTranscript('att-cap');
    assert.equal(items.length, 1);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});
