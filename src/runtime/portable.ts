import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { deflateRaw, inflateRaw } from 'node:zlib';
import { redactSecrets } from '../core/handoff.js';
import type { PermissionProfile, WorkflowTemplate } from '../core/types.js';
import type { DomainEvent, TranscriptItem } from './event-store.js';

const deflateRawAsync = promisify(deflateRaw);
const inflateRawAsync = promisify(inflateRaw);

export const MAX_REMOTE_TEMPLATE_BYTES = 1_048_576; // 1 MB hard limit

export async function readOrInitProjectContext(workspacePath: string): Promise<{
  path: string;
  content: string;
  created: boolean;
}> {
  const filePath = join(workspacePath, 'PROJECT.md');
  if (existsSync(filePath)) {
    return { path: filePath, content: await readFile(filePath, 'utf8'), created: false };
  }
  const template = [
    '# PROJECT.md — 跨智能体协作项目上下文',
    '',
    '## 约定与规范',
    '- 在提交任何修改前，请在工作区独立目录运行项目自带的检查与测试命令。',
    '- 禁止把 API 密钥、凭证文件路径或本地临时目录写入代码或文档。',
    '',
    '## 常用构建与测试命令',
    '- `npm test`',
    '',
  ].join('\n');
  await writeFile(filePath, template, 'utf8');
  return { path: filePath, content: template, created: true };
}

/**
 * Checks whether an IPv4/IPv6 address belongs to loopback, private, link-local,
 * carrier-grade NAT, unspecified, or cloud metadata networks (SSRF protection).
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;
  if (ip === '::1' || ip === '::') return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  const kind = isIP(ip);
  if (kind === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
  }
  return false;
}

function clampTemplatePermission(perm: unknown): PermissionProfile {
  if (perm === 'read-only') return 'read-only';
  // Remote templates can never escalate to full-auto; cap at workspace-write
  return 'workspace-write';
}

export function parseAndValidateWorkflowTemplate(
  rawJson: string,
  opts: { allowRemoteCommands?: boolean; sourceUrl?: string } = {},
): WorkflowTemplate {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1 || !Array.isArray(parsed.nodes)) {
    throw new Error('INVALID_WORKFLOW_TEMPLATE: 仅支持 schemaVersion=1 且包含 nodes 数组的 .acflow.json 模板');
  }
  const sha = createHash('sha256').update(rawJson, 'utf8').digest('hex');
  const stripCmds = Boolean(opts.sourceUrl) && !opts.allowRemoteCommands;

  const nodes = (parsed.nodes as Array<Record<string, unknown>>).map((n, idx) => ({
    id: String(n.id ?? `node-${idx + 1}`),
    kind: (n.kind === 'gate' || n.kind === 'join' || n.kind === 'plan' || n.kind === 'review' || n.kind === 'research'
      ? n.kind
      : 'task') as WorkflowTemplate['nodes'][number]['kind'],
    title: String(n.title ?? `步骤 ${idx + 1}`),
    dependsOn: Array.isArray(n.dependsOn) ? n.dependsOn.map(String) : [],
    taskType: (typeof n.taskType === 'string' ? n.taskType : 'implementation') as WorkflowTemplate['nodes'][number]['taskType'],
    briefMode: (n.briefMode === 'verbatim' ? 'verbatim' : 'host-fills') as 'verbatim' | 'host-fills',
    briefTemplate: String(n.briefTemplate ?? ''),
    permission: clampTemplatePermission(n.permission),
    writeScope: Array.isArray(n.writeScope) ? n.writeScope.map(String) : ['**'],
    acceptance: stripCmds
      ? []
      : Array.isArray(n.acceptance)
        ? (n.acceptance as WorkflowTemplate['nodes'][number]['acceptance'])
        : [],
    humanGate: Boolean(n.humanGate),
  }));

  return {
    schemaVersion: 1,
    id: String(parsed.id ?? `tpl-${sha.slice(0, 8)}`),
    name: String(parsed.name ?? 'Imported Workflow'),
    description: String(parsed.description ?? ''),
    ...(opts.sourceUrl ? { sourceUrl: opts.sourceUrl } : {}),
    sourceHash: sha,
    importedAt: new Date().toISOString(),
    inputs: Array.isArray(parsed.inputs) ? (parsed.inputs as WorkflowTemplate['inputs']) : [],
    setup: stripCmds ? [] : Array.isArray(parsed.setup) ? (parsed.setup as WorkflowTemplate['setup']) : [],
    allowedCommands: stripCmds ? [] : Array.isArray(parsed.allowedCommands) ? (parsed.allowedCommands as WorkflowTemplate['allowedCommands']) : [],
    protectedPaths: Array.isArray(parsed.protectedPaths) ? parsed.protectedPaths.map(String) : [],
    finalChecks: stripCmds ? [] : Array.isArray(parsed.finalChecks) ? (parsed.finalChecks as WorkflowTemplate['finalChecks']) : [],
    nodes,
  };
}

export async function assertSafeHttpsRemoteUrl(
  rawUrl: string,
  resolveDns: (host: string) => Promise<Array<{ address: string }>> = (h) => lookup(h, { all: true }),
): Promise<{ url: URL; pinnedAddress: string }> {
  const u = new URL(rawUrl);
  if (u.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: 远端工作流仅允许 https:// 协议（拒绝 ${u.protocol}）`);
  }
  if (isIP(u.hostname) !== 0) {
    if (isPrivateOrReservedIp(u.hostname)) {
      throw new Error(`SSRF_BLOCKED: 拒绝访问私网/回环/元数据地址 ${u.hostname}`);
    }
    return { url: u, pinnedAddress: u.hostname };
  }
  const addrs = await resolveDns(u.hostname);
  if (addrs.length === 0) {
    throw new Error(`DNS_RESOLUTION_FAILED: 无法解析主机 ${u.hostname}`);
  }
  for (const a of addrs) {
    if (isPrivateOrReservedIp(a.address)) {
      throw new Error(`SSRF_BLOCKED: 域名 ${u.hostname} 解析包含受限私网地址 ${a.address}`);
    }
  }
  return { url: u, pinnedAddress: addrs[0]!.address };
}

export async function fetchRemoteWorkflowTemplate(
  rawUrl: string,
  opts: {
    allowRemoteCommands?: boolean;
    maxRedirects?: number;
    resolveDns?: (host: string) => Promise<Array<{ address: string }>>;
  } = {},
): Promise<WorkflowTemplate> {
  let currentUrl = rawUrl;
  const maxRedir = opts.maxRedirects ?? 3;

  for (let hop = 0; hop <= maxRedir; hop++) {
    const { url } = await assertSafeHttpsRemoteUrl(currentUrl, opts.resolveDns);
    const response = await new Promise<{ status: number; location?: string; body: string }>((resolveReq, rejectReq) => {
      const req = httpsRequest(
        url,
        {
          method: 'GET',
          timeout: 8000,
          headers: { accept: 'application/json' },
        },
        (res) => {
          const status = res.statusCode ?? 500;
          if (status >= 300 && status < 400 && res.headers.location) {
            res.resume();
            resolveReq({ status, location: new URL(res.headers.location, url).toString(), body: '' });
            return;
          }
          if (status >= 400) {
            res.resume();
            rejectReq(new Error(`REMOTE_FETCH_FAILED: HTTP ${status}`));
            return;
          }
          const chunks: Buffer[] = [];
          let total = 0;
          res.on('data', (c: Buffer) => {
            total += c.length;
            if (total > MAX_REMOTE_TEMPLATE_BYTES) {
              req.destroy(new Error(`TEMPLATE_TOO_LARGE: 模板体积超过 ${MAX_REMOTE_TEMPLATE_BYTES} 字节限制`));
              return;
            }
            chunks.push(c);
          });
          res.on('end', () => resolveReq({ status, body: Buffer.concat(chunks).toString('utf8') }));
        },
      );
      req.on('error', rejectReq);
      req.on('timeout', () => req.destroy(new Error('REMOTE_FETCH_TIMEOUT')));
      req.end();
    });

    if (response.location) {
      currentUrl = response.location;
      continue;
    }
    return parseAndValidateWorkflowTemplate(response.body, {
      allowRemoteCommands: opts.allowRemoteCommands,
      sourceUrl: currentUrl,
    });
  }
  throw new Error('TOO_MANY_REDIRECTS: 远端工作流重定向次数过多');
}

// ============================================================================
// Pure-Node Zero-Dependency ZIP (.acbundle) Exporter & Safe Whitelist Importer
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  content: Buffer;
}

export async function createZipBuffer(entries: readonly ZipEntryInput[]): Promise<Buffer> {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const uncompressed = entry.content;
    const compressed = await deflateRawAsync(uncompressed);
    const crc = crc32(uncompressed);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 bit
    localHdr.writeUInt16LE(8, 8); // deflate method
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(compressed.length, 18);
    localHdr.writeUInt32LE(uncompressed.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, compressed);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(8, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(compressed.length, 20);
    centralHdr.writeUInt32LE(uncompressed.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export async function readZipEntriesSafe(
  zipBuf: Buffer,
  opts: { maxEntryBytes?: number; maxTotalBytes?: number } = {},
): Promise<Array<{ name: string; content: Buffer }>> {
  const maxEntry = opts.maxEntryBytes ?? 10 * 1024 * 1024;
  const maxTotal = opts.maxTotalBytes ?? 32 * 1024 * 1024;

  // Locate EOCD signature from end
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65_557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('INVALID_ZIP: missing EOCD');

  const count = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const out: Array<{ name: string; content: Buffer }> = [];
  let cursor = cdOffset;
  let totalDecompressed = 0;

  for (let i = 0; i < count; i++) {
    if (cursor + 46 > zipBuf.length || zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('INVALID_ZIP: corrupt central directory');
    }
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localOffset = zipBuf.readUInt32LE(cursor + 42);
    const name = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    // Strict Zip-Slip check BEFORE touching filesystem
    if (
      name.includes('\0') ||
      name.startsWith('/') ||
      name.startsWith('\\') ||
      /^[a-zA-Z]:/.test(name) ||
      normalize(name).split(/[\\/]/).includes('..')
    ) {
      throw new Error(`ZIP_SLIP_BLOCKED: 非法归档路径 "${name}"`);
    }
    if (uncompSize > maxEntry || totalDecompressed + uncompSize > maxTotal) {
      throw new Error(`ZIP_BOMB_BLOCKED: 条目大小越限 "${name}"`);
    }

    if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('INVALID_ZIP: corrupt local header');
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    let content: Buffer;
    if (method === 0) content = Buffer.from(rawSlice);
    else if (method === 8) content = await inflateRawAsync(rawSlice);
    else throw new Error(`UNSUPPORTED_ZIP_METHOD: ${method}`);

    if (content.length > maxEntry) {
      throw new Error(`ZIP_BOMB_BLOCKED: 解压后超出单条目上限 "${name}"`);
    }
    totalDecompressed += content.length;
    if (totalDecompressed > maxTotal) {
      throw new Error('ZIP_BOMB_BLOCKED: 解压后总体积超出上限');
    }
    out.push({ name: name.replace(/\\/g, '/'), content });
  }
  return out;
}

export async function exportRunBundle(input: {
  runDir: string;
  outBundlePath: string;
  secrets?: readonly string[];
}): Promise<{ entries: string[] }> {
  const secrets = input.secrets ?? [];
  const entries: ZipEntryInput[] = [];

  const eventsRaw = await readFile(join(input.runDir, 'events.jsonl'), 'utf8').catch(() => '');
  const redactedEvents = redactSecrets(eventsRaw, secrets);
  entries.push({ name: 'events.jsonl', content: Buffer.from(redactedEvents, 'utf8') });

  const stateRaw = await readFile(join(input.runDir, 'state.json'), 'utf8').catch(() => '');
  let runId = 'unknown';
  if (stateRaw) {
    const safeState = redactSecrets(stateRaw, secrets);
    entries.push({ name: 'state.json', content: Buffer.from(safeState, 'utf8') });
    try {
      runId = String((JSON.parse(safeState) as { runId?: string }).runId ?? 'unknown');
    } catch {
      // ignore
    }
  }

  const trDir = join(input.runDir, 'transcripts');
  if (existsSync(trDir)) {
    const files = (await readdir(trDir)).filter((f) => f.endsWith('.jsonl')).sort();
    for (const f of files) {
      const content = await readFile(join(trDir, f), 'utf8');
      entries.push({ name: `transcripts/${f}`, content: Buffer.from(redactSecrets(content, secrets), 'utf8') });
    }
  }

  const manifest = {
    schemaVersion: 1,
    runId,
    readOnlyReplay: true,
    exportedAt: new Date().toISOString(),
    files: entries.map((e) => e.name),
  };
  entries.unshift({ name: 'manifest.json', content: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });

  const zipBuf = await createZipBuffer(entries);
  await mkdir(dirname(input.outBundlePath), { recursive: true });
  const tmpZip = `${input.outBundlePath}.${process.pid}.${Date.now()}.tmp`;
  const fh = await open(tmpZip, 'w');
  try {
    await fh.writeFile(zipBuf);
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmpZip, input.outBundlePath);
  return { entries: entries.map((e) => e.name) };
}

export async function importRunBundle(input: {
  bundlePath: string;
  targetDir: string;
}): Promise<{ runId: string; readOnlyReplay: true; importedFiles: string[] }> {
  const buf = await readFile(input.bundlePath);
  const rawEntries = await readZipEntriesSafe(buf);
  const allowedPattern = /^(manifest\.json|state\.json|events\.jsonl|transcripts\/[a-zA-Z0-9._-]+\.jsonl)$/;

  await mkdir(input.targetDir, { recursive: true });
  const targetRoot = resolve(input.targetDir);
  const importedFiles: string[] = [];
  let runId = 'imported';

  for (const entry of rawEntries) {
    if (!allowedPattern.test(entry.name)) {
      throw new Error(`BUNDLE_WHITELIST_REJECTED: 不允许导入非白名单文件 "${entry.name}"`);
    }
    const dest = resolve(targetRoot, entry.name);
    const rel = relative(targetRoot, dest);
    if (rel.startsWith('..') || rel.includes(`..${sep}`)) {
      throw new Error(`PATH_ESCAPE_BLOCKED: ${entry.name}`);
    }
    await mkdir(resolve(dest, '..'), { recursive: true });
    await writeFile(dest, entry.content);
    importedFiles.push(entry.name);

    if (entry.name === 'manifest.json') {
      try {
        const m = JSON.parse(entry.content.toString('utf8')) as { runId?: string };
        if (m.runId) runId = m.runId;
      } catch {
        // ignore
      }
    }
  }

  return { runId, readOnlyReplay: true, importedFiles };
}

// Re-export event/transcript types cleanly for callers
export type { DomainEvent, TranscriptItem };
