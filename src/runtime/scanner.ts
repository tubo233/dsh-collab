import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { inferModelFamily } from '../core/routing.js';
import type { ModelCatalogEntry } from '../core/types.js';
import { buildMinimalEnv, resolveShimCommand } from '../drivers/process-tree.js';
import type { DshHostContext } from '../types/dsh-host.js';

const execFileAsync = promisify(execFile);

export interface DiscoveredCliInfo {
  agent: string;
  executable: string;
  found: boolean;
  version?: string;
  supportsAcp?: boolean;
  note?: string;
}

export interface ScanEnvironmentResult {
  catalog: ModelCatalogEntry[];
  clis: DiscoveredCliInfo[];
  scannedAt: string;
}

const CLI_KNOWN_SUBDIRS = [
  join('.qwen', 'bin'),
  join('.grok', 'bin'),
  join('.local', 'bin'),
  join('.cargo', 'bin'),
];

const CLI_CANDIDATES: ReadonlyArray<{ agent: string; names: string[]; supportsAcp?: boolean }> = [
  { agent: 'codex', names: ['codex'] },
  { agent: 'claude', names: ['claude'] },
  { agent: 'grok', names: ['grok'] },
  { agent: 'agy', names: ['agy', 'antigravity'] },
  { agent: 'qwen', names: ['qwen'] },
  { agent: 'opencode', names: ['opencode'], supportsAcp: true },
  { agent: 'gemini', names: ['gemini'] },
  { agent: 'pi', names: ['pi'], supportsAcp: true },
  { agent: 'dsh', names: ['dsh'], supportsAcp: true },
];

const DEFAULT_EFFORTS_BY_FAMILY: Record<string, { available: string[]; suggested: string[]; defaultEffort: string | null }> = {
  openai: { available: ['low', 'medium', 'high', 'xhigh'], suggested: ['medium', 'high', 'xhigh'], defaultEffort: 'high' },
  anthropic: { available: ['low', 'medium', 'high', 'max'], suggested: ['medium', 'high'], defaultEffort: 'high' },
  google: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'high' },
  deepseek: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'high' },
  zhipu: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'medium' },
  xai: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'medium' },
  alibaba: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'medium' },
  moonshot: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: 'medium' },
  unknown: { available: ['low', 'medium', 'high'], suggested: ['medium', 'high'], defaultEffort: null },
};

function canExecute(filePath: string): boolean {
  try {
    accessSync(filePath, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveLocalBinary(names: readonly string[]): string | undefined {
  const pathParts = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  const home = homedir();
  const extraDirs = [
    ...CLI_KNOWN_SUBDIRS.map((sub) => join(home, sub)),
    ...(process.env.APPDATA ? [join(process.env.APPDATA, 'npm')] : []),
  ];
  const dirs = [...new Set([...pathParts, ...extraDirs])];
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];

  for (const dir of dirs) {
    for (const base of names) {
      for (const ext of exts) {
        const candidate = join(dir, `${base}${ext}`);
        if (canExecute(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

async function probeCliVersion(executable: string, cwd: string): Promise<string | undefined> {
  const resolved = resolveShimCommand(executable);
  const isRawBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved.cmd);
  const cmd = isRawBatch ? (process.env.ComSpec ?? 'cmd.exe') : resolved.cmd;
  const args = isRawBatch
    ? ['/d', '/s', '/c', `"${resolved.cmd}" --version`]
    : [...resolved.baseArgs, '--version'];
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      env: buildMinimalEnv(),
      timeout: 3000,
      windowsHide: true,
    });
    const firstLine = `${stdout ?? ''}\n${stderr ?? ''}`
      .split(/\r?\n/)
      .find((l: string) => l.trim().length > 0);
    return firstLine?.trim().slice(0, 120);
  } catch {
    return undefined;
  }
}

function defaultModelEntryForCli(agent: string, cliFound: boolean): ModelCatalogEntry {
  const map: Record<string, { model: string; displayName: string; family: ModelCatalogEntry['family']; billing: ModelCatalogEntry['billing'] }> = {
    codex: { model: 'gpt-6.2-astra', displayName: 'Codex CLI (gpt-6.2-astra)', family: 'openai', billing: 'subscription' },
    claude: { model: 'claude-sonnet-4-5', displayName: 'Claude Code CLI', family: 'anthropic', billing: 'subscription' },
    grok: { model: 'grok-4', displayName: 'Grok CLI', family: 'xai', billing: 'subscription' },
    agy: { model: 'gemini-3-pro', displayName: 'Antigravity CLI', family: 'google', billing: 'subscription' },
    qwen: { model: 'qwen3-coder', displayName: 'Qwen CLI', family: 'alibaba', billing: 'unknown' },
    opencode: { model: 'opencode-default', displayName: 'OpenCode CLI', family: 'unknown', billing: 'unknown' },
    gemini: { model: 'gemini-3-pro', displayName: 'Gemini CLI', family: 'google', billing: 'subscription' },
    pi: { model: 'pi-default', displayName: 'Pi Coding CLI', family: 'unknown', billing: 'unknown' },
    dsh: { model: 'dsh-acp', displayName: 'DSH ACP Profile', family: 'deepseek', billing: 'unknown' },
  };
  const meta = map[agent] ?? { model: `${agent}-default`, displayName: agent, family: 'unknown' as const, billing: 'unknown' as const };
  const efforts = DEFAULT_EFFORTS_BY_FAMILY[meta.family] ?? DEFAULT_EFFORTS_BY_FAMILY.unknown!;
  return {
    agent,
    provider: agent,
    model: meta.model,
    displayName: meta.displayName,
    family: meta.family,
    quotaGroup: `cli:${agent}`,
    billing: meta.billing,
    availableEfforts: efforts.available,
    suggestedEfforts: efforts.suggested,
    defaultEffort: efforts.defaultEffort,
    credentialReady: cliFound,
    verified: false,
    isDshNative: false,
  };
}

/**
 * Safely enumerates DSH configured providers/models (secret-free via `ctx.llm` + `ctx.credentials.describe`)
 * and local CLIs (`--version` probe with stripped env, zero secret file reads).
 */
export async function scanEnvironmentCatalog(
  ctx?: DshHostContext,
  opts: { probeClis?: boolean; cwd?: string } = {},
): Promise<ScanEnvironmentResult> {
  const catalog: ModelCatalogEntry[] = [];
  const clis: DiscoveredCliInfo[] = [];
  const cwd = opts.cwd ?? process.cwd();
  const shouldProbe = opts.probeClis ?? true;

  // 1. Dynamic DSH configured models (colon-preserving model IDs)
  if (ctx?.llm) {
    const providers = ctx.llm.listProviders();
    const configurable = ctx.llm.listConfigurableProviders?.() ?? [];
    const configurableMap = new Map(configurable.map((p) => [p.provider, p]));

    for (const p of providers) {
      let models: Array<{ provider: string; id: string; name?: string }>;
      try {
        models = await ctx.llm.listModels(p.id);
      } catch {
        continue;
      }
      const cfgInfo = configurableMap.get(p.id);
      let providerCredReady = true;
      if (ctx.credentials?.describe && cfgInfo?.settingsNs) {
        try {
          const desc = await ctx.credentials.describe({ kind: 'settings', namespace: cfgInfo.settingsNs, path: cfgInfo.settingsPath });
          providerCredReady = Boolean(desc.configured);
        } catch {
          providerCredReady = true;
        }
      }

      for (const m of models) {
        const modelId = m.id; // Never split on ':' (e.g. "cn:deepseek-v4.1-flash")
        let resolvedEfforts: string[] | undefined;
        let defaultEffort: string | null = null;
        let contextWindow: number | undefined;
        if (ctx.llm.resolveModelInfo) {
          try {
            const info = await ctx.llm.resolveModelInfo(p.id, modelId);
            contextWindow = info.context?.contextWindow;
            if (info.reasoning?.efforts?.length) {
              resolvedEfforts = info.reasoning.efforts.map((e) => e.id);
              defaultEffort = info.reasoning.defaultEffort ?? resolvedEfforts[0] ?? null;
            }
          } catch {
            // Optional per-model resolution
          }
        }
        const family = inferModelFamily(modelId, p.id);
        const famEfforts = DEFAULT_EFFORTS_BY_FAMILY[family] ?? DEFAULT_EFFORTS_BY_FAMILY.unknown!;
        const availableEfforts = resolvedEfforts ?? famEfforts.available;
        catalog.push({
          agent: 'dsh',
          provider: p.id,
          model: modelId,
          displayName: m.name ?? `${p.name || p.id} · ${modelId}`,
          family,
          quotaGroup: `dsh:${p.id}`,
          billing: 'pay-per-use',
          contextWindow,
          availableEfforts,
          suggestedEfforts: resolvedEfforts ? resolvedEfforts : famEfforts.suggested,
          defaultEffort: resolvedEfforts ? defaultEffort : famEfforts.defaultEffort,
          credentialReady: providerCredReady,
          verified: providerCredReady,
          isDshNative: true,
        });
      }
    }
  }

  // 2. Local CLI discovery (non-secret binary/version probe only)
  if (shouldProbe) {
    for (const candidate of CLI_CANDIDATES) {
      const executable = resolveLocalBinary(candidate.names);
      if (!executable) {
        clis.push({ agent: candidate.agent, executable: '', found: false, supportsAcp: candidate.supportsAcp });
        continue;
      }
      const version = await probeCliVersion(executable, cwd);
      const found = Boolean(executable);
      clis.push({
        agent: candidate.agent,
        executable,
        found,
        version,
        supportsAcp: candidate.supportsAcp,
      });
      if (candidate.agent !== 'dsh') {
        catalog.push(defaultModelEntryForCli(candidate.agent, found));
      }
    }
  }

  return {
    catalog,
    clis,
    scannedAt: new Date().toISOString(),
  };
}

/** Subscribes to DSH's 5 provider/model/credential hot-reload events with debounced refresh. */
export function watchCatalogHotReload(
  ctx: DshHostContext,
  onRefresh: () => Promise<void> | void,
  debounceMs = 250,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const trigger = () => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) void onRefresh();
    }, debounceMs);
    timer.unref?.();
  };

  const events = [
    'llm/providers-updated',
    'llm/provider-models-updated',
    'credentials/changed',
    'settings/changed',
    'subagent/providers-updated',
  ];
  const unsubs = events.map((ev) => ctx.on(ev, trigger));

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    for (const off of unsubs) off();
  };
}
