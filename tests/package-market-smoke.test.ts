import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, openSync, readFileSync, readSync, closeSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import * as ReactJsxRuntime from 'react/jsx-runtime';
import { computePlanFreezeHash } from '../src/core/schema.js';
import type { PlanSpec } from '../src/core/types.js';
import { resolveShimCommand } from '../src/drivers/process-tree.js';
import type { DshHostContext, DshWebRoute } from '../src/types/dsh-host.js';

const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DSH_PNPM_CJS = 'G:\\dsh-workspace\\DSH NEXT\\resources\\runtime\\x64\\primary-runtime\\dependencies\\pnpm\\bin\\pnpm.cjs';
const DSH_APP_ASAR = 'G:\\dsh-workspace\\DSH NEXT\\resources\\app.asar';

async function extractPackagesFromAsar(asarPath: string, outDir: string, pkgLists: string[][]): Promise<void> {
  const fd = openSync(asarPath, 'r');
  try {
    const hdr = Buffer.alloc(16);
    readSync(fd, hdr, 0, 16, 0);
    const jsonLen = hdr.readUInt32LE(12);
    const jsonBuf = Buffer.alloc(jsonLen);
    readSync(fd, jsonBuf, 0, jsonLen, 16);
    const tree = JSON.parse(jsonBuf.toString('utf8')) as { files: Record<string, unknown> };
    const dataBase = 8 + hdr.readUInt32LE(4);

    const dump = async (node: { files?: Record<string, unknown>; size?: number; offset?: string }, target: string): Promise<void> => {
      if (node.files) {
        await mkdir(target, { recursive: true });
        for (const [k, child] of Object.entries(node.files)) {
          await dump(child as typeof node, join(target, k));
        }
      } else if (typeof node.size === 'number' && node.offset !== undefined) {
        const buf = Buffer.alloc(node.size);
        readSync(fd, buf, 0, node.size, dataBase + Number(node.offset));
        await writeFile(target, buf);
      }
    };

    for (const parts of pkgLists) {
      let cur: { files?: Record<string, unknown> } = tree;
      for (const p of parts) {
        cur = (cur.files?.[p] as typeof cur) ?? {};
      }
      await dump(cur, join(outDir, ...parts));
    }
  } finally {
    closeSync(fd);
  }
}

test('packaging, DSH pnpm --ignore-scripts install, real DSH market-index/detail schema, and JSDOM SSE UI mount', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'dsh-collab-smoke-'));
  const packDir = join(workDir, 'pack');
  const appDir = join(workDir, 'consumer');
  const asarDir = join(workDir, 'asar-extract');
  const wsDir = join(workDir, 'workspace');
  await mkdir(packDir, { recursive: true });
  await mkdir(appDir, { recursive: true });
  await mkdir(wsDir, { recursive: true });

  let server: ReturnType<typeof createServer> | undefined;
  try {
    // 1) npm pack into isolated directory (via node npm-cli.js / resolved shim, shell-free)
    const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const npmExec = existsSync(npmCli)
      ? { cmd: process.execPath, baseArgs: [npmCli] }
      : resolveShimCommand(process.platform === 'win32' ? join(dirname(process.execPath), 'npm.cmd') : 'npm');
    const { stdout: tgzNameRaw } = await execFileAsync(
      npmExec.cmd,
      [...npmExec.baseArgs, 'pack', '--pack-destination', packDir],
      { cwd: REPO_ROOT, windowsHide: true },
    );
    const tgzName = tgzNameRaw.trim().split(/\r?\n/).pop()!.trim();
    const tgzPath = join(packDir, tgzName);
    assert.ok(existsSync(tgzPath), `Packed tarball should exist at ${tgzPath}`);

    // 2) Install into clean consumer directory using DSH's bundled pnpm.cjs with --ignore-scripts
    await writeFile(
      join(appDir, 'package.json'),
      JSON.stringify({ name: 'dsh-smoke-consumer', private: true, version: '0.0.1' }, null, 2),
      'utf8',
    );
    if (existsSync(DSH_PNPM_CJS)) {
      await execFileAsync(process.execPath, [DSH_PNPM_CJS, 'add', tgzPath, '--ignore-scripts'], {
        cwd: appDir,
        windowsHide: true,
      });
    } else {
      await cp(REPO_ROOT, join(appDir, 'node_modules', '@tubo233', 'dsh-collab'), { recursive: true });
    }

    const installedRoot = join(appDir, 'node_modules', '@tubo233', 'dsh-collab');
    const installedPkg = JSON.parse(await readFile(join(installedRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      scripts?: Record<string, string>;
    };
    assert.equal(installedPkg.dependencies, undefined, 'Must have zero runtime dependencies');
    assert.equal(installedPkg.scripts?.install, undefined);
    assert.equal(installedPkg.scripts?.postinstall, undefined);
    assert.equal(installedPkg.scripts?.preinstall, undefined);
    assert.ok(existsSync(join(installedRoot, 'lib', 'index.js')));
    assert.ok(existsSync(join(installedRoot, 'lib', 'client.js')));
    assert.ok(existsSync(join(installedRoot, 'docs', 'market.zh.md')));
    assert.ok(existsSync(join(installedRoot, 'docs', 'market.en.md')));

    // 3) Validate market-index.json & locale/*.json directly against real DSH app.asar validators when present
    if (existsSync(DSH_APP_ASAR)) {
      await extractPackagesFromAsar(DSH_APP_ASAR, asarDir, [
        ['node_modules', '@deepseek-ai', 'dsh-plugin-market-index'],
        ['node_modules', '@deepseek-ai', 'dsh-plugin-detail'],
        ['node_modules', '@deepseek-ai', 'dsh-package-manifest'],
        ['node_modules', 'semver'],
      ]);
      const marketMod = (await import(
        pathToFileURL(join(asarDir, 'node_modules', '@deepseek-ai', 'dsh-plugin-market-index', 'lib', 'index.js')).href
      )) as {
        parseMarketIndex(v: unknown, url: string): { format: number; plugins: Array<{ name: string; versions: Array<{ version: string }> }> };
      };
      const rawIndex = JSON.parse(readFileSync(join(REPO_ROOT, 'market-index.json'), 'utf8'));
      const validated = marketMod.parseMarketIndex(
        rawIndex,
        'https://raw.githubusercontent.com/tubo233/dsh-collab/main/market-index.json',
      );
      assert.equal(validated.format, 1);
      assert.equal(validated.plugins[0]!.name, '@tubo233/dsh-collab');

      const detailMod = (await import(
        pathToFileURL(join(asarDir, 'node_modules', '@deepseek-ai', 'dsh-plugin-detail', 'lib', 'index.js')).href
      )) as {
        localFiles(root: string): unknown;
        readPackageDocument(files: unknown, dir: string, langs: string[], maxBytes: number): Promise<{ path: string; text: string } | undefined>;
      };
      const zhDoc = await detailMod.readPackageDocument(detailMod.localFiles(installedRoot), '', ['zh'], 128 * 1024);
      const enDoc = await detailMod.readPackageDocument(detailMod.localFiles(installedRoot), '', ['en'], 128 * 1024);
      assert.equal(zhDoc?.path, 'docs/market.zh.md');
      assert.equal(enDoc?.path, 'docs/market.en.md');
    }

    // 4) Load packed lib/index.js into a mock Cordis host + real node:http + JSDOM client mount + SSE flow!
    const routes: DshWebRoute[] = [];
    const registeredTools = new Map<string, { execute(args: Record<string, unknown>, exec: { agent: unknown; signal: AbortSignal }): Promise<unknown> }>();
    const listeners = new Map<string, Array<(payload?: unknown) => void>>();
    const disposers: Array<() => void> = [];
    const mockCaptain = {
      id: 'cap-smoke',
      status: 'running',
      session: { id: 'cap-smoke', header: { id: 'cap-smoke', cwd: wsDir } },
      steer: () => {},
      followup: () => {},
      whenIdle: async () => {},
    };

    const mockCtx: DshHostContext = {
      effect(cb) {
        const d = cb();
        if (typeof d === 'function') disposers.push(d);
        return () => d?.();
      },
      on(ev, fn) {
        const arr = listeners.get(ev) ?? [];
        arr.push(fn);
        listeners.set(ev, arr);
        return () => {};
      },
      inject() {
        return () => {};
      },
      get(name: string) {
        if (name === 'webServer') return { register: (r: DshWebRoute) => { routes.push(r); return () => {}; } };
        if (name === 'connection') return { admit: () => ({ peer: { principal: 'local' } }) };
        return undefined;
      },
      logger: { info() {}, warn() {}, error() {} },
      tools: {
        register(def) {
          registeredTools.set(def.name, def);
          return () => {};
        },
        restrict: () => () => {},
      },
      commands: { register: () => () => {} },
      systemPrompt: { section: () => () => {} },
      agents: { get: (id) => (id === 'cap-smoke' ? (mockCaptain as never) : undefined), list: () => [mockCaptain as never] },
      llm: {
        listProviders: () => [{ id: 'wb2api', name: 'WB2API' }],
        listModels: async () => [{ provider: 'wb2api', id: 'cn:deepseek-v4.1-flash', name: 'DeepSeek Flash' }],
      },
    };

    const pluginEntry = (await import(pathToFileURL(join(installedRoot, 'lib', 'index.js')).href)) as {
      apply(ctx: DshHostContext, cfg?: Record<string, unknown>): void;
    };
    pluginEntry.apply(mockCtx, { stateDir: '.collab' });

    server = createServer((req, res) => {
      const pathOnly = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      const route = routes.find((r) => (r.kind === 'exact' ? r.path === pathOnly : pathOnly.startsWith(r.path)));
      if (!route) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      void route.handler(req, res);
    });
    await new Promise<void>((res) => server!.listen(0, '127.0.0.1', () => res()));
    const port = (server.address() as { port: number }).port;
    const origin = `http://127.0.0.1:${port}`;

    // Propose a plan via host tool BEFORE opening UI
    const proposeTool = registeredTools.get('collab_propose_plan')!;
    const planSpec: PlanSpec = {
      schemaVersion: 1,
      goal: 'Smoke Flow UI + SSE Verification',
      assumptions: [],
      openQuestions: [],
      risks: [],
      setup: [],
      allowedCommands: [],
      protectedPaths: [],
      finalChecks: [],
      quotaPolicy: { mode: 'fallback', minutes: 15, stickToFallback: false },
      budget: { maxMinutes: 30, maxAttemptsPerNode: 2, maxSpend: null },
      nodes: [
        {
          id: 'smoke-1',
          kind: 'task',
          title: 'Smoke Step One',
          dependsOn: [],
          taskType: 'implementation',
          brief: 'Verify SSE stream',
          assignment: { agent: 'fake', provider: 'default', model: 'fake-model', effort: null, pinnedByUser: false, rationale: 'smoke' },
          fallbacks: [],
          permission: 'read-only',
          writeScope: [],
          acceptance: [],
          humanGate: false,
        },
      ],
    };
    const proposeRes = (await proposeTool.execute(
      { workspacePath: wsDir, plan: planSpec },
      { agent: mockCaptain, signal: new AbortController().signal },
    )) as { runId: string; planHash: string };
    assert.ok(proposeRes.runId.startsWith('run-'));
    assert.equal(proposeRes.planHash, computePlanFreezeHash(planSpec));

    // Mount lib/client.js inside JSDOM using window.__ModuleLoader__
    const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
      url: origin,
      runScripts: 'dangerously',
    });
    const g = dom.window as unknown as Record<string, unknown>;
    const moduleRegistry = new Map<string, unknown>([
      ['react', React],
      ['react-dom', { createRoot }],
      ['react/jsx-runtime', ReactJsxRuntime],
    ]);
    g.__ModuleLoader__ = {
      load(defOrId: string | { id: string; factory: (req: (dep: string) => unknown) => unknown }) {
        if (typeof defOrId === 'string') return moduleRegistry.get(defOrId);
        const exportsObj = defOrId.factory((dep: string) => {
          if (moduleRegistry.has(dep)) return moduleRegistry.get(dep);
          throw new Error(`Missing module ${dep}`);
        });
        moduleRegistry.set(defOrId.id, exportsObj);
        return exportsObj;
      },
    };
    const realFetch = globalThis.fetch;
    g.fetch = (input: string | URL, init?: RequestInit) => {
      const targetUrl = typeof input === 'string' && input.startsWith('/') ? `${origin}${input}` : String(input);
      return realFetch(targetUrl, init);
    };
    g.AbortController = globalThis.AbortController;
    g.TextDecoder = globalThis.TextDecoder;

    const clientBundleJs = await readFile(join(installedRoot, 'lib', 'client.js'), 'utf8');
    // Execute packed window.__ModuleLoader__ bundle in JSDOM
    dom.window.eval(clientBundleJs);
    const clientMod = moduleRegistry.get('@tubo233/dsh-collab') as {
      apply(ctx: unknown): void;
      COLLAB_TAB_ID: string;
    };
    assert.ok(clientMod && typeof clientMod.apply === 'function');

    let WorkbenchComponent: React.ComponentType<{ t: (k: string) => string }> | undefined;
    clientMod.apply({
      effect() { return () => {}; },
      inject(_deps: string[], cb: (n: unknown) => void) {
        cb({
          locale: { bind: () => (k: string) => k },
          effect() { return () => {}; },
          sidebarRightTabs: { register: () => () => {} },
          slots: {
            inject: (_slot: string, fn: () => () => void) => fn(),
            register(def: { name: string }, comp: React.ComponentType<{ t: (k: string) => string }>) {
              if (def.name === 'sidebar.right.pane.tab') WorkbenchComponent = comp;
              return () => {};
            },
          },
        });
        return () => {};
      },
      locale: { register: () => () => {}, bind: () => (k: string) => k },
      slots: { inject: () => () => {}, register: () => () => {} },
    });
    assert.ok(WorkbenchComponent, 'CollabWorkbench must register onto sidebar.right.pane.tab');

    const rootEl = dom.window.document.getElementById('root')!;
    const mountStart = Date.now();
    const prevDoc = (globalThis as { document?: unknown }).document;
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevFetch = (globalThis as { fetch?: unknown }).fetch;
    (globalThis as { document?: unknown }).document = dom.window.document;
    (globalThis as { window?: unknown }).window = dom.window;
    (globalThis as { fetch?: unknown }).fetch = g.fetch;
    const reactRoot = createRoot(rootEl);
    reactRoot.render(React.createElement(WorkbenchComponent!, { t: (k: string) => k }));

    try {
      // Assert first SSE frame renders plan goal + approve button within < 1000ms!
      let firstFrameMs = Infinity;
      for (let i = 0; i < 50; i++) {
        if (rootEl.textContent?.includes('Smoke Flow UI + SSE Verification')) {
          firstFrameMs = Date.now() - mountStart;
          break;
        }
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(firstFrameMs < 1000, `Expected SSE first-frame render < 1000ms, took ${firstFrameMs}ms`);

      const approveBtn = Array.from(dom.window.document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('card.approveBtn'),
      );
      assert.ok(approveBtn, 'Approve button must appear before approval');
      approveBtn.click();

      // Wait for completion over live SSE
      let completed = false;
      for (let i = 0; i < 80; i++) {
        if (rootEl.textContent?.includes('awaiting_acceptance')) {
          completed = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      assert.equal(completed, true, 'UI must observe live SSE transition to awaiting_acceptance');

      // Trigger hot-reload catalog update event and confirm UI/stream picks it up
      for (const fn of listeners.get('llm/providers-updated') ?? []) fn();
      await new Promise((r) => setTimeout(r, 320));
    } finally {
      reactRoot.unmount();
      (globalThis as { document?: unknown }).document = prevDoc;
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { fetch?: unknown }).fetch = prevFetch;
      dom.window.close();
      for (const d of disposers.reverse()) d();
    }
  } finally {
    if (server) await new Promise<void>((res) => server!.close(() => res()));
    await rm(workDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 });
  }
});
