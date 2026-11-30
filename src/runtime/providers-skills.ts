import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export interface WorkerProviderProfile {
  id: string;
  name: string;
  driver: 'codex' | 'claude' | 'openai-compatible';
  baseUrl: string;
  /** Origin bound at the moment user attached a credential; prevents silent endpoint swaps leaking keys. */
  boundOrigin: string;
  credentialId?: string;
  defaultModel?: string;
  mcpAllowlist?: Record<string, { command: string; args?: string[]; env?: Record<string, string> }>;
}

export interface CcSwitchImportedMetadata {
  id: string;
  name: string;
  driver: 'codex' | 'claude' | 'openai-compatible';
  baseUrl: string;
  boundOrigin: string;
  defaultModel?: string;
  sourceFile: string;
}

export function normalizeBaseUrlOrigin(baseUrl: string): string {
  const u = new URL(baseUrl);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error(`INVALID_BASE_URL: 仅支持 http/https 接口地址 (${u.protocol})`);
  }
  return u.origin.toLowerCase();
}

export function assertOriginBoundCredential(profile: WorkerProviderProfile, secret?: string): string | undefined {
  if (!secret) return undefined;
  const currentOrigin = normalizeBaseUrlOrigin(profile.baseUrl);
  if (currentOrigin !== profile.boundOrigin.toLowerCase()) {
    throw new Error(
      `ORIGIN_MISMATCH_SECRET_BLOCKED: 接口地址源站 (${currentOrigin}) 与凭证绑定源站 (${profile.boundOrigin}) 不一致，拒绝自动注入密钥`,
    );
  }
  return secret;
}

export async function materializeProviderProfileForAttempt(input: {
  profile: WorkerProviderProfile;
  secret?: string;
  attemptTempDir: string;
}): Promise<{ env: Record<string, string>; tempFiles: string[] }> {
  const verifiedSecret = assertOriginBoundCredential(input.profile, input.secret);
  const env: Record<string, string> = {};
  const tempFiles: string[] = [];

  await mkdir(input.attemptTempDir, { recursive: true });

  if (input.profile.driver === 'codex') {
    const codexHome = join(input.attemptTempDir, 'codex-home');
    await mkdir(codexHome, { recursive: true });
    const configLines = [
      `model_provider = "custom"`,
      ...(input.profile.defaultModel ? [`model = ${JSON.stringify(input.profile.defaultModel)}`] : []),
      ``,
      `[model_providers.custom]`,
      `name = ${JSON.stringify(input.profile.name)}`,
      `base_url = ${JSON.stringify(input.profile.baseUrl)}`,
      `wire_api = "responses"`,
    ];
    if (input.profile.mcpAllowlist && Object.keys(input.profile.mcpAllowlist).length > 0) {
      for (const [srvName, srvCfg] of Object.entries(input.profile.mcpAllowlist)) {
        configLines.push(
          ``,
          `[mcp_servers.${srvName}]`,
          `command = ${JSON.stringify(srvCfg.command)}`,
          ...(srvCfg.args ? [`args = ${JSON.stringify(srvCfg.args)}`] : []),
        );
      }
    }
    const cfgPath = join(codexHome, 'config.toml');
    await writeFile(cfgPath, configLines.join('\n') + '\n', 'utf8');
    tempFiles.push(cfgPath);

    if (verifiedSecret) {
      const authPath = join(codexHome, 'auth.json');
      await writeFile(authPath, JSON.stringify({ OPENAI_API_KEY: verifiedSecret }), { encoding: 'utf8', mode: 0o600 });
      tempFiles.push(authPath);
    }
    env.CODEX_HOME = codexHome;
  } else if (input.profile.driver === 'claude') {
    env.ANTHROPIC_BASE_URL = input.profile.baseUrl;
    if (verifiedSecret) {
      env.ANTHROPIC_AUTH_TOKEN = verifiedSecret;
    }
    if (input.profile.mcpAllowlist && Object.keys(input.profile.mcpAllowlist).length > 0) {
      const mcpPath = join(input.attemptTempDir, 'claude-mcp.json');
      await writeFile(mcpPath, JSON.stringify({ mcpServers: input.profile.mcpAllowlist }, null, 2), 'utf8');
      env.DSH_COLLAB_CLAUDE_MCP_FILE = mcpPath;
      tempFiles.push(mcpPath);
    }
  } else {
    env.OPENAI_BASE_URL = input.profile.baseUrl;
    if (verifiedSecret) env.OPENAI_API_KEY = verifiedSecret;
  }

  return { env, tempFiles };
}

/**
 * Read-only scan of `~/.cc-switch` extracting ONLY non-secret metadata (`name`, `baseUrl`, `model`).
 * Raw API keys/tokens present in source configs are never returned or persisted.
 */
export async function importCcSwitchMetadata(
  ccSwitchDir = join(homedir(), '.cc-switch'),
): Promise<CcSwitchImportedMetadata[]> {
  if (!existsSync(ccSwitchDir)) return [];
  const candidates = (await readdir(ccSwitchDir)).filter((f) => f.endsWith('.json'));
  const results: CcSwitchImportedMetadata[] = [];

  for (const file of candidates) {
    const full = join(ccSwitchDir, file);
    const raw = await readFile(full, 'utf8').catch(() => '');
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const collect = (item: Record<string, unknown>, idx: number) => {
      const rawUrl = item.baseUrl ?? item.base_url ?? item.endpoint ?? item.apiBase;
      if (typeof rawUrl !== 'string') return;
      let origin: string;
      try {
        origin = normalizeBaseUrlOrigin(rawUrl);
      } catch {
        return;
      }
      const id = String(item.id ?? `${file}-${idx}`);
      const name = String(item.name ?? item.label ?? id);
      const driverRaw = String(item.app ?? item.driver ?? item.type ?? '').toLowerCase();
      const driver: CcSwitchImportedMetadata['driver'] = driverRaw.includes('codex')
        ? 'codex'
        : driverRaw.includes('claude')
          ? 'claude'
          : 'openai-compatible';
      const model = typeof item.model === 'string' ? item.model : undefined;
      results.push({ id, name, driver, baseUrl: rawUrl, boundOrigin: origin, defaultModel: model, sourceFile: file });
    };

    if (Array.isArray(parsed)) {
      parsed.forEach((p, idx) => {
        if (p && typeof p === 'object') collect(p as Record<string, unknown>, idx);
      });
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.providers)) {
        obj.providers.forEach((p, idx) => {
          if (p && typeof p === 'object') collect(p as Record<string, unknown>, idx);
        });
      } else {
        collect(obj, 0);
      }
    }
  }

  return results;
}

export async function computeSkillTreeHash(skillDir: string): Promise<string> {
  const hash = createHash('sha256');
  const walk = async (dir: string, relBase = ''): Promise<void> => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      if (e.isDirectory()) {
        hash.update(`D:${rel}\n`);
        await walk(full, rel);
      } else if (e.isFile()) {
        const content = await readFile(full);
        hash.update(`F:${rel}:${content.length}:`);
        hash.update(content);
        hash.update('\n');
      }
    }
  };
  await walk(resolve(skillDir));
  return hash.digest('hex');
}

export interface ProjectedSkillHandle {
  targetPath: string;
  backupPath?: string;
  usedCopyFallback: boolean;
  contentHash: string;
}

export async function projectSkillsIntoWorkspace(input: {
  workspaceDir: string;
  skills: ReadonlyArray<{ name: string; sourceDir: string }>;
  backupRoot: string;
}): Promise<ProjectedSkillHandle[]> {
  const skillsDestRoot = join(input.workspaceDir, '.agents', 'skills');
  await mkdir(skillsDestRoot, { recursive: true });
  await mkdir(input.backupRoot, { recursive: true });

  const handles: ProjectedSkillHandle[] = [];
  for (const sk of input.skills) {
    if (!/^[a-zA-Z0-9._-]+$/.test(sk.name)) {
      throw new Error(`INVALID_SKILL_NAME: ${sk.name}`);
    }
    const contentHash = await computeSkillTreeHash(sk.sourceDir);
    const targetPath = join(skillsDestRoot, sk.name);
    let backupPath: string | undefined;

    if (existsSync(targetPath)) {
      const st = await lstat(targetPath);
      backupPath = join(input.backupRoot, `${sk.name}.${Date.now()}.bak`);
      if (st.isSymbolicLink()) {
        await rm(targetPath, { recursive: true, force: true });
        backupPath = undefined;
      } else {
        await rename(targetPath, backupPath);
      }
    }

    let usedCopyFallback = false;
    try {
      await symlink(resolve(sk.sourceDir), targetPath, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      usedCopyFallback = true;
      await mkdir(dirname(targetPath), { recursive: true });
      await cp(resolve(sk.sourceDir), targetPath, { recursive: true });
    }

    handles.push({ targetPath, backupPath, usedCopyFallback, contentHash });
  }
  return handles;
}

export async function restoreProjectedSkills(handles: ReadonlyArray<ProjectedSkillHandle>): Promise<void> {
  for (const h of handles) {
    await rm(h.targetPath, { recursive: true, force: true }).catch(() => {});
    if (h.backupPath && existsSync(h.backupPath)) {
      await rename(h.backupPath, h.targetPath).catch(() => {});
    }
  }
}
