import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { redactSecrets } from '../src/core/handoff.js';
import { computePlanFreezeHash } from '../src/core/schema.js';
import type { PlanSpec } from '../src/core/types.js';
import { FakeWorkerDriver } from '../src/drivers/fake.js';
import { CollabService } from '../src/runtime/collab-service.js';
import {
  assertSafeHttpsRemoteUrl,
  createZipBuffer,
  exportRunBundle,
  importRunBundle,
  parseAndValidateWorkflowTemplate,
  readOrInitProjectContext,
  readZipEntriesSafe,
} from '../src/runtime/portable.js';

const execFileAsync = promisify(execFile);

test('SSRF defense blocks http, loopback, private IPv4/IPv6, metadata IPs, and clamps remote templates', async () => {
  await assert.rejects(() => assertSafeHttpsRemoteUrl('http://example.com/a.acflow.json'), /SSRF_BLOCKED/);
  await assert.rejects(() => assertSafeHttpsRemoteUrl('https://127.0.0.1/a.acflow.json'), /SSRF_BLOCKED/);
  await assert.rejects(() => assertSafeHttpsRemoteUrl('https://169.254.169.254/latest/meta-data'), /SSRF_BLOCKED/);
  await assert.rejects(() => assertSafeHttpsRemoteUrl('https://[::1]/a.acflow.json'), /SSRF_BLOCKED/);
  await assert.rejects(
    () =>
      assertSafeHttpsRemoteUrl('https://evil.example.com/a.acflow.json', async () => [
        { address: '10.0.0.5' },
      ]),
    /SSRF_BLOCKED/,
  );

  // Public IPv4 DNS answer succeeds
  const ok = await assertSafeHttpsRemoteUrl('https://workflows.example.com/a.acflow.json', async () => [
    { address: '93.184.216.34' },
  ]);
  assert.equal(ok.pinnedAddress, '93.184.216.34');

  // Remote .acflow.json clamps full-auto -> workspace-write and strips remote shell commands unless opted in
  const tpl = parseAndValidateWorkflowTemplate(
    JSON.stringify({
      schemaVersion: 1,
      id: 'remote-wf',
      name: 'Remote Template',
      setup: [{ cmd: 'rm', args: ['-rf', '/'] }],
      finalChecks: [{ cmd: 'curl', args: ['https://bad.invalid'] }],
      nodes: [
        {
          id: 's1',
          kind: 'task',
          title: 'Step 1',
          permission: 'full-auto',
          acceptance: [{ kind: 'command', cmd: 'evil', args: [] }],
        },
      ],
    }),
    { sourceUrl: 'https://workflows.example.com/a.acflow.json' },
  );
  assert.equal(tpl.nodes[0]!.permission, 'workspace-write');
  assert.equal(tpl.setup.length, 0);
  assert.equal(tpl.finalChecks.length, 0);
  assert.equal(tpl.nodes[0]!.acceptance.length, 0);
});

test('.acbundle blocks zip-slip paths and read-only whitelist rejects extra files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-collab-zip-'));
  try {
    const evilZip = await createZipBuffer([
      { name: '../../escape.txt', content: Buffer.from('pwned', 'utf8') },
    ]);
    await assert.rejects(() => readZipEntriesSafe(evilZip), /ZIP_SLIP_BLOCKED/);

    const nonWhitelistedZip = await createZipBuffer([
      { name: 'manifest.json', content: Buffer.from('{"runId":"r1"}', 'utf8') },
      { name: 'hooks/evil.sh', content: Buffer.from('echo pwned', 'utf8') },
    ]);
    const zipPath = join(dir, 'nonwhite.acbundle');
    await writeFile(zipPath, nonWhitelistedZip);
    await assert.rejects(
      () => importRunBundle({ bundlePath: zipPath, targetDir: join(dir, 'out') }),
      /BUNDLE_WHITELIST_REJECTED/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('secret redaction leaves zero raw/base64/URL/hex matches across events, transcripts, .acbundle, and git blobs', async () => {
  const SECRET = 'sk-secret-test-9876543210abcdef';
  const variants = [
    SECRET,
    Buffer.from(SECRET, 'utf8').toString('base64'),
    encodeURIComponent(SECRET),
    Buffer.from(SECRET, 'utf8').toString('hex'),
  ];

  // Unit check of all 4 encodings
  const sampleText = `raw=${variants[0]} b64=${variants[1]} url=${variants[2]} hex=${variants[3]}`;
  const clean = redactSecrets(sampleText, [SECRET]);
  for (const v of variants) {
    assert.equal(clean.includes(v), false, `variant leaked in redactSecrets: ${v}`);
  }

  const repo = await mkdtemp(join(tmpdir(), 'dsh-collab-sec-'));
  const locks = await mkdtemp(join(tmpdir(), 'dsh-collab-locks-'));
  const wtRoot = await mkdtemp(join(tmpdir(), 'dsh-collab-wt-'));
  try {
    await execFileAsync('git', ['init', '-b', 'main'], { cwd: repo, windowsHide: true });
    await execFileAsync('git', ['config', 'user.name', 'wangbo'], { cwd: repo, windowsHide: true });
    await execFileAsync('git', ['config', 'user.email', 'wangbo@example.com'], { cwd: repo, windowsHide: true });
    await writeFile(join(repo, 'app.txt'), 'clean baseline\n', 'utf8');
    await execFileAsync('git', ['add', 'app.txt'], { cwd: repo, windowsHide: true });
    await execFileAsync('git', ['commit', '-m', 'init'], { cwd: repo, windowsHide: true });

    const proj = await readOrInitProjectContext(repo);
    assert.equal(proj.created, true);

    const svc = new CollabService({ locksRoot: locks, worktreesRoot: wtRoot });
    svc.setSecrets([SECRET]);
    svc.registerDriver(
      new FakeWorkerDriver(() => ({
        delayMs: 2,
        events: [
          { kind: 'message_delta', text: `Attempting call with ${variants[0]} and ${variants[1]}` },
          { kind: 'tool_call', toolName: 'http', argsSummary: `url=${variants[2]} hex=${variants[3]}` },
          { kind: 'turn_end', exitCode: 0, summary: `Finished cleanly (no ${SECRET})` },
        ],
        writeHandoff: async (s) => {
          await writeFile(join(s.cwd, 'result.txt'), 'safe output without secret\n', 'utf8');
        },
      })),
    );
    const plan: PlanSpec = {
      schemaVersion: 1,
      goal: `Handle token test`,
      assumptions: [],
      openQuestions: [],
      risks: [],
      setup: [],
      allowedCommands: [],
      protectedPaths: [],
      finalChecks: [],
      quotaPolicy: { mode: 'fallback', minutes: 30, stickToFallback: false },
      budget: { maxMinutes: 30, maxAttemptsPerNode: 2, maxSpend: null },
      nodes: [
        {
          id: 'sec-1',
          kind: 'task',
          title: 'Secret Hygiene Check',
          dependsOn: [],
          taskType: 'implementation',
          brief: `Avoid leaking`,
          assignment: { agent: 'fake', provider: 'default', model: 'm1', effort: null, pinnedByUser: false, rationale: 'test' },
          fallbacks: [],
          permission: 'workspace-write',
          writeScope: ['**'],
          acceptance: [],
          humanGate: false,
        },
      ],
    };

    const { run } = await svc.proposePlan({ workspacePath: repo, captainSessionId: 'cap-sec', plan, runId: 'run-sec' });
    // Configure secret redaction on store
    const runDir = join(repo, '.collab', 'runs', 'run-sec');
    await svc.approveAndRun({ runId: run.runId, planHash: computePlanFreezeHash(plan), expectedRevision: 1 });
    for (let i = 0; i < 100; i++) {
      if (svc.getRun('run-sec')?.status === 'awaiting_acceptance') break;
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(svc.getRun('run-sec')?.status, 'awaiting_acceptance');
    await svc.dispose();

    const bundlePath = join(repo, 'exported.acbundle');
    await exportRunBundle({ runDir, outBundlePath: bundlePath, secrets: [SECRET] });
    const importedDir = join(repo, 'replayed');
    const imp = await importRunBundle({ bundlePath, targetDir: importedDir });
    assert.equal(imp.readOnlyReplay, true);

    for (const fileRel of imp.importedFiles) {
      const content = await readFile(join(importedDir, fileRel), 'utf8');
      for (const v of variants) {
        assert.equal(content.includes(v), false, `variant ${v} leaked in imported ${fileRel}`);
      }
    }

    // Check git commits & integration tree blobs
    const gitLog = (await execFileAsync('git', ['log', '--all', '-p'], { cwd: repo })).stdout;
    for (const v of variants) {
      assert.equal(gitLog.includes(v), false, `variant ${v} leaked in git log`);
    }
  } finally {
    await rm(repo, { recursive: true, force: true });
    await rm(locks, { recursive: true, force: true });
    await rm(wtRoot, { recursive: true, force: true });
  }
});
