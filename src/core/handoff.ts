import type { AttemptRecord, PlanNode } from './types.js';

function toBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  if (typeof btoa === 'function') return btoa(bin);
  // Pure fallback base64 encoder
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += chars[(n >> 18) & 63]! + chars[(n >> 12) & 63]!;
    out += b !== undefined ? chars[(n >> 6) & 63]! : '=';
    out += c !== undefined ? chars[n & 63]! : '=';
  }
  return out;
}

function toHex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Redacts raw, base64, URL-encoded, and hex representations of any known secret
 * on line-buffered text before writing events, logs, transcripts, or bundles.
 */
export function redactSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret || secret.length < 6) continue;
    const variants = [
      secret,
      toBase64(secret),
      encodeURIComponent(secret),
      toHex(secret),
    ];
    for (const v of variants) {
      if (v.length >= 6 && out.includes(v)) {
        out = out.split(v).join('[REDACTED]');
      }
    }
  }
  return out;
}

export interface HandoffBundleInput {
  node: PlanNode;
  previousAttempt: AttemptRecord;
  progressNotes: string;
  gitStatusSummary: string;
  diffStatSummary: string;
  recentTurnsSummary: string;
  failureDetail: string;
  secrets?: readonly string[];
}

export function assembleHandoffBundle(input: HandoffBundleInput): string {
  const { node, previousAttempt, progressNotes, gitStatusSummary, diffStatSummary, recentTurnsSummary, failureDetail } = input;
  const raw = [
    `# 接手交接包 — 步骤「${node.title}」(${node.id})`,
    '',
    '## 1. 原任务目标与写入边界',
    node.brief,
    '',
    `- 允许修改范围：${node.writeScope.join(', ') || '**'}`,
    `- 权限档位：${node.permission}`,
    '',
    '## 2. 上一次尝试失败原因',
    `- 执行者：${previousAttempt.route.agent} (${previousAttempt.route.provider}/${previousAttempt.route.model})`,
    `- 错误分类：${previousAttempt.errorKind ?? 'unknown'}`,
    `- 详情：${failureDetail || previousAttempt.errorMessage || '无'}`,
    '',
    '## 3. 工作区进度笔记 (.collab-node/progress.md)',
    progressNotes.trim() || '（暂无进度笔记）',
    '',
    '## 4. 当前工作区文件状态与改动统计',
    '```text',
    gitStatusSummary.trim() || '(clean)',
    '---',
    diffStatSummary.trim() || '(no diff)',
    '```',
    '',
    '## 5. 最近操作摘要',
    recentTurnsSummary.trim() || '（无历史记录）',
    '',
    '请直接从当前独立工作区的文件现状继续完成剩余工作，并在 `.collab-node/handoff.json` 写出你的交付结果。',
    '',
  ].join('\n');

  return redactSecrets(raw, input.secrets ?? []);
}
