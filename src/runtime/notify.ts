import { createHmac } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { join } from 'node:path';

export type NotifyChannelKind =
  | 'webhook'
  | 'wecom'
  | 'feishu'
  | 'dingtalk'
  | 'onebot'
  | 'serverchan'
  | 'pushplus'
  | 'bark'
  | 'ntfy'
  | 'telegram';

export interface NotifyChannelConfig {
  id: string;
  kind: NotifyChannelKind;
  enabled: boolean;
  url: string;
  secret?: string;
  targetId?: string; // e.g. OneBot user_id / group_id, Telegram chat_id
  onebotMode?: 'private' | 'group';
}

export interface CollabNotifyEvent {
  eventId: string;
  runId: string;
  kind: 'run.awaiting_approval' | 'run.needs_attention' | 'run.awaiting_acceptance' | 'run.completed' | 'run.failed';
  title: string;
  body: string;
  timestamp: string;
}

export function signWebhookBody(secret: string, bodyJson: string): string {
  const digest = createHmac('sha256', secret).update(bodyJson, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

function buildChannelRequest(
  cfg: NotifyChannelConfig,
  event: CollabNotifyEvent,
): { url: string; headers: Record<string, string>; body?: string; method: 'POST' | 'GET' } {
  const summaryText = `[DSH Collab] ${event.title}\nRun: ${event.runId}\n${event.body}`;
  switch (cfg.kind) {
    case 'webhook': {
      const body = JSON.stringify(event);
      const headers: Record<string, string> = {
        'content-type': 'application/json',
        'x-collab-event-id': event.eventId,
      };
      if (cfg.secret) {
        headers['x-collab-signature-256'] = signWebhookBody(cfg.secret, body);
      }
      return { url: cfg.url, method: 'POST', headers, body };
    }
    case 'wecom':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ msgtype: 'text', text: { content: summaryText } }),
      };
    case 'feishu': {
      const payload: Record<string, unknown> = { msg_type: 'text', content: { text: summaryText } };
      if (cfg.secret) {
        const ts = String(Math.floor(Date.now() / 1000));
        const sign = createHmac('sha256', `${ts}\n${cfg.secret}`).update('').digest('base64');
        payload.timestamp = ts;
        payload.sign = sign;
      }
      return { url: cfg.url, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) };
    }
    case 'dingtalk': {
      let url = cfg.url;
      if (cfg.secret) {
        const ts = Date.now();
        const sig = encodeURIComponent(
          createHmac('sha256', cfg.secret).update(`${ts}\n${cfg.secret}`, 'utf8').digest('base64'),
        );
        const sep = url.includes('?') ? '&' : '?';
        url = `${url}${sep}timestamp=${ts}&sign=${sig}`;
      }
      return {
        url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ msgtype: 'text', text: { content: summaryText } }),
      };
    }
    case 'onebot': {
      const base = cfg.url.replace(/\/+$/, '');
      const isGroup = cfg.onebotMode === 'group';
      const endpoint = isGroup ? `${base}/send_group_msg` : `${base}/send_private_msg`;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (cfg.secret) headers.authorization = `Bearer ${cfg.secret}`;
      const bodyObj = isGroup
        ? { group_id: Number(cfg.targetId ?? 0), message: summaryText }
        : { user_id: Number(cfg.targetId ?? 0), message: summaryText };
      return { url: endpoint, method: 'POST', headers, body: JSON.stringify(bodyObj) };
    }
    case 'serverchan':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: event.title, desp: event.body }),
      };
    case 'pushplus':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: cfg.secret ?? '', title: event.title, content: event.body }),
      };
    case 'bark':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: event.title, body: event.body, group: 'dsh-collab' }),
      };
    case 'ntfy':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8', title: event.title },
        body: event.body,
      };
    case 'telegram':
      return {
        url: cfg.url,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: cfg.targetId ?? '', text: summaryText }),
      };
  }
}

async function sendHttp(reqSpec: ReturnType<typeof buildChannelRequest>, timeoutMs = 6000): Promise<number> {
  const u = new URL(reqSpec.url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error(`UNSUPPORTED_NOTIFY_PROTOCOL: ${u.protocol}`);
  }
  const fn = u.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise<number>((resolve, reject) => {
    const req = fn(
      u,
      {
        method: reqSpec.method,
        headers: reqSpec.headers,
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        const code = res.statusCode ?? 500;
        if (code >= 400) reject(new Error(`NOTIFY_HTTP_${code}`));
        else resolve(code);
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('NOTIFY_TIMEOUT')));
    if (reqSpec.body) req.write(reqSpec.body, 'utf8');
    req.end();
  });
}

export class NotificationOutbox {
  readonly logPath: string;
  private deliveredKeys = new Set<string>();
  private loaded = false;

  constructor(dataDir: string) {
    this.logPath = join(dataDir, 'notifications.jsonl');
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const raw = await readFile(this.logPath, 'utf8').catch(() => '');
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const rec = JSON.parse(line) as { deliveryKey?: string; status?: string };
        if (rec.deliveryKey && rec.status === 'delivered') {
          this.deliveredKeys.add(rec.deliveryKey);
        }
      } catch {
        // ignore corrupt trailing line
      }
    }
  }

  async dispatch(
    channels: readonly NotifyChannelConfig[],
    event: CollabNotifyEvent,
  ): Promise<Array<{ channelId: string; status: 'delivered' | 'deduplicated' | 'failed'; error?: string }>> {
    await this.ensureLoaded();
    await mkdir(join(this.logPath, '..'), { recursive: true });
    const results: Array<{ channelId: string; status: 'delivered' | 'deduplicated' | 'failed'; error?: string }> = [];

    for (const ch of channels) {
      if (!ch.enabled) continue;
      const deliveryKey = `${ch.id}:${event.eventId}`;
      if (this.deliveredKeys.has(deliveryKey)) {
        results.push({ channelId: ch.id, status: 'deduplicated' });
        continue;
      }
      try {
        const reqSpec = buildChannelRequest(ch, event);
        await sendHttp(reqSpec);
        this.deliveredKeys.add(deliveryKey);
        await appendFile(
          this.logPath,
          JSON.stringify({ deliveryKey, status: 'delivered', sentAt: new Date().toISOString() }) + '\n',
          'utf8',
        );
        results.push({ channelId: ch.id, status: 'delivered' });
      } catch (err) {
        results.push({
          channelId: ch.id,
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  }
}
