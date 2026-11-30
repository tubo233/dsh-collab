import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AcpDriver } from '../src/drivers/acp.js';
import { buildClaudeArgs, parseClaudeStreamLine } from '../src/drivers/claude.js';
import { GENERIC_CLI_PROFILES, GenericCliDriver } from '../src/drivers/cli-generic.js';
import type { NormalizedWorkerEvent, WorkerSessionSpec } from '../src/drivers/types.js';

function makeSpec(agent: string, overrides: Partial<WorkerSessionSpec> = {}): WorkerSessionSpec {
  return {
    attemptId: 'att-drv-1',
    runId: 'run-drv',
    nodeId: 'n1',
    route: { agent, provider: 'default', model: `${agent}-test`, effort: 'high' },
    cwd: process.cwd(),
    permission: 'read-only',
    briefPath: join(process.cwd(), 'brief.md'),
    promptText: 'Say hello',
    ...overrides,
  };
}

test('claude & generic CLI argv isolation + AGY empty-response exit-0 failure detection', async () => {
  const claudeRoArgs = buildClaudeArgs(makeSpec('claude', { permission: 'read-only' }));
  assert.ok(claudeRoArgs.includes('--strict-mcp-config'));
  assert.ok(claudeRoArgs.includes('plan'));

  const claudeRwArgs = buildClaudeArgs(makeSpec('claude', { permission: 'workspace-write' }));
  assert.ok(claudeRwArgs.includes('acceptEdits'));

  const parsedClaude = parseClaudeStreamLine(
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Implemented fix' }] } }),
  );
  assert.equal(parsedClaude[0]?.kind, 'message_delta');

  const grokArgs = GENERIC_CLI_PROFILES.grok.buildArgs(makeSpec('grok'));
  assert.ok(grokArgs.includes('--offline'));
  assert.ok(grokArgs.includes('--no-mcp'));

  // Spawn fake node script simulating AGY exiting 0 with completely empty stdout
  const tmpDir = await mkdtemp(join(tmpdir(), 'dsh-collab-agy-'));
  const prevAgyBin = process.env.DSH_COLLAB_AGY_BIN;
  try {
    const emptyExitCmd = join(tmpDir, 'fake-agy.cmd');
    await writeFile(emptyExitCmd, '@echo off\r\nexit /b 0\r\n', 'utf8');
    // Also test via node shim pattern (resolveShimCommand runs node directly or cmd)
    const emptyExitJs = join(tmpDir, 'agy-empty.mjs');
    await writeFile(emptyExitJs, 'process.exit(0);\n', 'utf8');
    const wrapperCmd = join(tmpDir, 'agy.cmd');
    await writeFile(wrapperCmd, '"%dp0%\\agy-empty.mjs" %*\r\n', 'utf8');

    process.env.DSH_COLLAB_AGY_BIN = wrapperCmd;
    const drv = new GenericCliDriver('agy');
    const sess = await drv.start(makeSpec('agy', { cwd: tmpDir }), new AbortController().signal);
    const events: NormalizedWorkerEvent[] = [];
    for await (const ev of sess.events) events.push(ev);
    assert.ok(events.some((e) => e.kind === 'error'), 'AGY exit 0 with empty response must surface as error');
  } finally {
    if (prevAgyBin === undefined) delete process.env.DSH_COLLAB_AGY_BIN;
    else process.env.DSH_COLLAB_AGY_BIN = prevAgyBin;
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('ACP driver executes initialize -> session/new -> session/prompt over stdio JSON-RPC', async () => {
  const tmpDir = await mkdtemp(join(tmpdir(), 'dsh-collab-acp-'));
  try {
    const fakeAcpJs = join(tmpDir, 'mock-acp.mjs');
    await writeFile(
      fakeAcpJs,
      `
      import readline from 'node:readline';
      const rl = readline.createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const msg = JSON.parse(line);
        if (msg.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ok: true } }) + '\\n');
        } else if (msg.method === 'session/new') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'acp-s1' } }) + '\\n');
        } else if (msg.method === 'session/prompt') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { kind: 'message_delta', text: 'ACP streamed delta' } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { summary: 'ACP finished' } }) + '\\n');
        }
      });
      `,
      'utf8',
    );
    const wrapperCmd = join(tmpDir, 'mock-acp.cmd');
    await writeFile(wrapperCmd, '"%dp0%\\mock-acp.mjs" %*\r\n', 'utf8');

    const acp = new AcpDriver({ cmd: wrapperCmd, args: [] });
    const sess = await acp.start(makeSpec('acp', { cwd: tmpDir }), new AbortController().signal);
    const events: NormalizedWorkerEvent[] = [];
    for await (const ev of sess.events) events.push(ev);

    assert.ok(events.some((e) => e.kind === 'message_delta' && e.text === 'ACP streamed delta'));
    assert.ok(events.some((e) => e.kind === 'turn_end' && e.exitCode === 0));
    await sess.dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 });
  }
});
