import assert from 'node:assert/strict';
import { appendFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import fc from 'fast-check';
import { computeReadyNodeIds, detectCycles, layoutBatchColumns } from '../src/core/dag.ts';
import { buildManualPlan, computePlanFreezeHash, sha256Hex, validatePlanSpec } from '../src/core/schema.ts';
import { checkRunLivenessInvariant, lockNodeForAttempt, swapUnstartedAssignment } from '../src/core/state-machine.ts';
import type { NodeRuntimeState, PlanNode, PlanSpec } from '../src/core/types.ts';
import { FakeWorkerDriver } from '../src/drivers/fake.ts';
import { CollabService } from '../src/runtime/collab-service.ts';
import { RunEventStore } from '../src/runtime/event-store.ts';
import { COLLAB_HOST_PROMPT_SECTION, COLLAB_HOST_PROMPT_SHA256 } from '../src/server/prompt.ts';

function makeNode(id: string, dependsOn: string[] = []): PlanNode {
  return {
    id,
    kind: 'task',
    title: `Step ${id}`,
    dependsOn,
    taskType: 'implementation',
    brief: `Complete ${id}`,
    assignment: {
      agent: 'fake',
      provider: 'default',
      model: 'fake-model',
      effort: null,
      pinnedByUser: false,
      rationale: 'test',
    },
    fallbacks: [],
    permission: 'workspace-write',
    writeScope: ['**'],
    acceptance: [],
    humanGate: false,
  };
}

test('property: valid DAG has no cycles and batch columns strictly respect dependency order', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 2, max: 12 }),
      fc.array(fc.tuple(fc.nat(11), fc.nat(11)), { maxLength: 30 }),
      (count, rawEdges) => {
        const nodes: PlanNode[] = Array.from({ length: count }, (_, i) => makeNode(`n${i}`, []));
        for (const [a, b] of rawEdges) {
          const from = a % count;
          const to = b % count;
          if (from < to && !nodes[to]!.dependsOn.includes(`n${from}`)) {
            nodes[to]!.dependsOn.push(`n${from}`);
          }
        }
        assert.equal(detectCycles(nodes), null);
        const cols = layoutBatchColumns(nodes);
        const colOf = new Map<string, number>();
        for (const col of cols) {
          for (const id of col.nodeIds) colOf.set(id, col.columnIndex);
        }
        for (const n of nodes) {
          for (const dep of n.dependsOn) {
            assert.ok(colOf.get(dep)! < colOf.get(n.id)!);
          }
        }
      },
    ),
    { numRuns: 100 },
  );
});

test('validation rejects cyclic DAGs and pinnedByUser reassignment', () => {
  const cyclic: PlanSpec = {
    schemaVersion: 1,
    goal: 'cycle test',
    assumptions: [],
    openQuestions: [],
    risks: [],
    setup: [],
    allowedCommands: [],
    protectedPaths: [],
    finalChecks: [],
    quotaPolicy: { mode: 'wait-up-to', minutes: 30, stickToFallback: false },
    budget: { maxMinutes: 60, maxAttemptsPerNode: 3, maxSpend: null },
    nodes: [makeNode('a', ['b']), makeNode('b', ['a'])],
  };
  const res = validatePlanSpec(cyclic);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.message.includes('cycle')));

  const pinned = buildManualPlan({
    goal: 'manual',
    steps: [{ id: 's1', title: 'S1', brief: 'Do it', agent: 'codex', provider: 'default', model: 'gpt-6.2-astra', effort: 'high' }],
  });
  const mutated: PlanSpec = {
    ...pinned,
    nodes: [{ ...pinned.nodes[0]!, assignment: { ...pinned.nodes[0]!.assignment, agent: 'claude' } }],
  };
  const pinnedRes = validatePlanSpec(mutated, [], pinned);
  assert.equal(pinnedRes.valid, false);
  assert.ok(pinnedRes.errors.some((e) => e.message.includes('PINNED_ASSIGNMENT_CHANGED')));
});

test('CAS ready->active lock and unstarted swap mutual exclusion', () => {
  const baseNode: NodeRuntimeState = {
    nodeId: 's1',
    version: 1,
    status: 'ready',
    assignment: makeNode('s1').assignment,
    fallbacks: [],
    swappedFromInitial: false,
    attemptIds: [],
    attemptsUsed: 0,
    hostFeedbackRetriesUsed: 0,
    reviewRoundsUsed: 0,
    askHostCount: 0,
  };
  const swapped = swapUnstartedAssignment(baseNode, 1, {
    agent: 'codex',
    provider: 'default',
    model: 'gpt-6.2-astra',
    effort: null,
  });
  assert.equal(swapped.version, 2);
  assert.equal(swapped.assignment.agent, 'codex');
  assert.throws(() => lockNodeForAttempt(swapped, 1, 'att-1'), /VERSION_CONFLICT/);

  const locked = lockNodeForAttempt(swapped, 2, 'att-1');
  assert.equal(locked.status, 'active');
  assert.throws(
    () => swapUnstartedAssignment(locked, locked.version, { agent: 'claude', provider: 'default', model: 'sonnet', effort: null }),
    /INVALID_STATE/,
  );
});

test('host system prompt section UTF-8 SHA-256 stays byte-locked', () => {
  assert.equal(sha256Hex(COLLAB_HOST_PROMPT_SECTION), COLLAB_HOST_PROMPT_SHA256);
  assert.ok(!COLLAB_HOST_PROMPT_SECTION.includes('2026-'));
});

test('event store checkpoint replay matches full replay and tolerates truncated trailing line', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-collab-ev-'));
  try {
    const store = new RunEventStore(dir);
    const plan = buildManualPlan({
      goal: 'ev test',
      steps: [{ id: 's1', title: 'Step 1', brief: 'Work', agent: 'fake', provider: 'default', model: 'm1', effort: null }],
    });
    const rt: Record<string, NodeRuntimeState> = {
      s1: {
        nodeId: 's1',
        version: 1,
        status: 'planned',
        assignment: plan.nodes[0]!.assignment,
        fallbacks: [],
        swappedFromInitial: false,
        attemptIds: [],
        attemptsUsed: 0,
        hostFeedbackRetriesUsed: 0,
        reviewRoundsUsed: 0,
        askHostCount: 0,
      },
    };
    await store.append(
      'run.created',
      {
        initialState: {
          schemaVersion: 1,
          runId: 'run-ev1',
          repoCommonDir: dir,
          workspacePath: dir,
          captainSessionId: 'cap-1',
          integrationBranch: 'collab/run-ev1',
          status: 'awaiting_approval',
          revision: 1,
          approvedByUser: false,
          paused: false,
          plan,
          nodes: rt,
          attempts: {},
          lastSeq: 0,
          epoch: 1,
          createdAt: '2026-11-30T00:00:00Z',
          updatedAt: '2026-11-30T00:00:00Z',
          totalEstimatedSpendUsd: 0,
          softConstraintWarnings: [],
        },
      },
      { epoch: 1, runId: 'run-ev1' },
    );
    await store.append('run.approved', { planHash: computePlanFreezeHash(plan) }, { epoch: 1, runId: 'run-ev1' });
    await appendFile(store.eventsPath, '{"seq":3,"broken":', 'utf8');

    const storeA = new RunEventStore(dir);
    const fromCheckpoint = await storeA.loadOrReplay(false);
    const storeB = new RunEventStore(dir);
    const fromScratch = await storeB.loadOrReplay(true);

    assert.deepEqual(fromCheckpoint.state, fromScratch.state);
    assert.equal(fromScratch.events.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('approval gate: 0 worker launches prior to approval, duplicate clicks idempotent, DAG completes & wakes host', async () => {
  const wsDir = await mkdtemp(join(tmpdir(), 'dsh-collab-ws-'));
  const locksDir = await mkdtemp(join(tmpdir(), 'dsh-collab-locks-'));
  try {
    const svc = new CollabService({ locksRoot: locksDir });
    const fake = svc.getDriver('fake') as FakeWorkerDriver;
    const notices: string[] = [];
    svc.onNotice((n) => {
      notices.push(n.noticeId);
    });

    const plan: PlanSpec = {
      schemaVersion: 1,
      goal: 'A+B then C',
      assumptions: [],
      openQuestions: [],
      risks: [],
      setup: [],
      allowedCommands: [],
      protectedPaths: [],
      finalChecks: [],
      quotaPolicy: { mode: 'wait-up-to', minutes: 30, stickToFallback: false },
      budget: { maxMinutes: 60, maxAttemptsPerNode: 3, maxSpend: null },
      nodes: [makeNode('A'), makeNode('B'), makeNode('C', ['A', 'B'])],
    };

    const { run } = await svc.proposePlan({
      workspacePath: wsDir,
      captainSessionId: 'cap-1',
      plan,
    });
    assert.equal(fake.startCalls.length, 0);
    assert.deepEqual(computeReadyNodeIds(run.plan.nodes, run.nodes), ['A', 'B']);
    assert.equal(checkRunLivenessInvariant(run).ok, true);

    const hash = computePlanFreezeHash(run.plan);
    await assert.rejects(() => svc.approveAndRun({ runId: run.runId, planHash: 'wrong', expectedRevision: 1 }), /PLAN_HASH_MISMATCH/);
    await assert.rejects(
      () => svc.approveAndRun({ runId: run.runId, planHash: hash, expectedRevision: 1, captainSessionId: 'wrong-cap' }),
      /UNAUTHORIZED_APPROVAL/,
    );
    assert.equal(fake.startCalls.length, 0);

    // Duplicate approve calls
    await Promise.all([
      svc.approveAndRun({ runId: run.runId, planHash: hash, expectedRevision: 1, captainSessionId: 'cap-1' }),
      svc.approveAndRun({ runId: run.runId, planHash: hash, expectedRevision: 1, captainSessionId: 'cap-1' }),
    ]);

    // Wait for completion
    for (let i = 0; i < 60; i++) {
      const cur = svc.getRun(run.runId);
      if (cur?.status === 'awaiting_acceptance') break;
      await new Promise((r) => setTimeout(r, 25));
    }

    const doneRun = svc.getRun(run.runId)!;
    assert.equal(doneRun.status, 'awaiting_acceptance');
    assert.equal(fake.startCalls.length, 3);
    assert.equal(doneRun.nodes['A']!.status, 'succeeded');
    assert.equal(doneRun.nodes['B']!.status, 'succeeded');
    assert.equal(doneRun.nodes['C']!.status, 'succeeded');
    assert.equal(checkRunLivenessInvariant(doneRun).ok, true);
    assert.equal(notices.length, 1);

    await svc.dispose();
  } finally {
    await rm(wsDir, { recursive: true, force: true });
    await rm(locksDir, { recursive: true, force: true });
  }
});
