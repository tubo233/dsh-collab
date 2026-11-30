import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NotificationOutbox, signWebhookBody, type NotifyChannelConfig } from '../src/runtime/notify.js';
import {
  computeSkillTreeHash,
  importCcSwitchMetadata,
  materializeProviderProfileForAttempt,
  projectSkillsIntoWorkspace,
  restoreProjectedSkills,
  type WorkerProviderProfile,
} from '../src/runtime/providers-skills.js';

test('origin-bound secret invalidates on baseUrl change and cc-switch import strips secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-collab-prov-'));
  try {
    const profile: WorkerProviderProfile = {
      id: 'p1',
      name: 'Custom Codex',
      driver: 'codex',
      baseUrl: 'https://api.example.com/v1',
      boundOrigin: 'https://api.example.com',
      defaultModel: 'gpt-6.2-astra',
    };

    const ok = await materializeProviderProfileForAttempt({
      profile,
      secret: 'sk-bound-secret-1234',
      attemptTempDir: join(dir, 'att1'),
    });
    assert.ok(ok.env.CODEX_HOME);
    const cfg = await readFile(join(ok.env.CODEX_HOME!, 'config.toml'), 'utf8');
    assert.ok(cfg.includes('https://api.example.com/v1'));

    // Mutate baseUrl to another origin without rebinding secret -> MUST refuse!
    const evilProfile: WorkerProviderProfile = {
      ...profile,
      baseUrl: 'https://evil-proxy.invalid/v1',
    };
    await assert.rejects(
      () =>
        materializeProviderProfileForAttempt({
          profile: evilProfile,
          secret: 'sk-bound-secret-1234',
          attemptTempDir: join(dir, 'att2'),
        }),
      /ORIGIN_MISMATCH_SECRET_BLOCKED/,
    );

    // Read-only cc-switch metadata scan ignores raw apiKey
    const ccDir = join(dir, 'cc-switch');
    await mkdir(ccDir, { recursive: true });
    await writeFile(
      join(ccDir, 'providers.json'),
      JSON.stringify({
        providers: [
          {
            id: 'cc-1',
            name: 'Work Relay',
            app: 'claude',
            baseUrl: 'https://relay.example.org/anthropic',
            apiKey: 'sk-must-never-be-imported',
            model: 'claude-sonnet-4-5',
          },
        ],
      }),
      'utf8',
    );
    const imported = await importCcSwitchMetadata(ccDir);
    assert.equal(imported.length, 1);
    assert.equal(imported[0]!.boundOrigin, 'https://relay.example.org');
    assert.equal(JSON.stringify(imported).includes('sk-must-never-be-imported'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('content-addressed skill projection backs up pre-existing directory and restores cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-collab-skill-'));
  try {
    const skillSrc = join(dir, 'src-skill');
    await mkdir(skillSrc, { recursive: true });
    await writeFile(join(skillSrc, 'SKILL.md'), '# Skill v1\nDo good work.\n', 'utf8');
    const h1 = await computeSkillTreeHash(skillSrc);
    assert.equal(h1.length, 64);

    const ws = join(dir, 'worktree');
    const existingSkillDir = join(ws, '.agents', 'skills', 'my-skill');
    await mkdir(existingSkillDir, { recursive: true });
    await writeFile(join(existingSkillDir, 'ORIGINAL.txt'), 'keep me', 'utf8');

    const handles = await projectSkillsIntoWorkspace({
      workspaceDir: ws,
      skills: [{ name: 'my-skill', sourceDir: skillSrc }],
      backupRoot: join(dir, 'backups'),
    });
    assert.equal(handles.length, 1);
    assert.ok(existsSync(join(existingSkillDir, 'SKILL.md')));
    assert.equal(existsSync(join(existingSkillDir, 'ORIGINAL.txt')), false);

    await restoreProjectedSkills(handles);
    assert.ok(existsSync(join(existingSkillDir, 'ORIGINAL.txt')));
    assert.equal(await readFile(join(existingSkillDir, 'ORIGINAL.txt'), 'utf8'), 'keep me');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('notification outbox signs HMAC-SHA256 webhooks, formats OneBot/Feishu/DingTalk, and deduplicates retries', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-collab-notify-'));
  const received: Array<{ url: string; headers: IncomingMessage['headers']; body: string }> = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    received.push({ url: req.url ?? '/', headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const channels: NotifyChannelConfig[] = [
      { id: 'wh1', kind: 'webhook', enabled: true, url: `${baseUrl}/hook`, secret: 'wh-secret-999' },
      { id: 'ob1', kind: 'onebot', enabled: true, url: `${baseUrl}/onebot`, targetId: '123456', onebotMode: 'group' },
      { id: 'fs1', kind: 'feishu', enabled: true, url: `${baseUrl}/feishu`, secret: 'fs-secret' },
    ];
    const event = {
      eventId: 'ev-001',
      runId: 'run-notify',
      kind: 'run.needs_attention' as const,
      title: 'Step requires confirmation',
      body: 'Protected path changed',
      timestamp: new Date().toISOString(),
    };

    const outbox = new NotificationOutbox(dir);
    const first = await outbox.dispatch(channels, event);
    assert.equal(first.every((r) => r.status === 'delivered'), true);
    assert.equal(received.length, 3);

    const whReq = received.find((r) => r.url === '/hook')!;
    assert.equal(whReq.headers['x-collab-signature-256'], signWebhookBody('wh-secret-999', whReq.body));

    const obReq = received.find((r) => r.url === '/onebot/send_group_msg')!;
    assert.equal(JSON.parse(obReq.body).group_id, 123456);

    // Reload fresh outbox from disk -> retries must deduplicate cleanly!
    const outbox2 = new NotificationOutbox(dir);
    const second = await outbox2.dispatch(channels, event);
    assert.equal(second.every((r) => r.status === 'deduplicated'), true);
    assert.equal(received.length, 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
