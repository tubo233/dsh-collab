export type NotifyChannelKind = 'webhook' | 'wecom' | 'feishu' | 'dingtalk' | 'onebot' | 'serverchan' | 'pushplus' | 'bark' | 'ntfy' | 'telegram';
export interface NotifyChannelConfig {
    id: string;
    kind: NotifyChannelKind;
    enabled: boolean;
    url: string;
    secret?: string;
    targetId?: string;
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
export declare function signWebhookBody(secret: string, bodyJson: string): string;
export declare class NotificationOutbox {
    readonly logPath: string;
    private deliveredKeys;
    private loaded;
    constructor(dataDir: string);
    private ensureLoaded;
    dispatch(channels: readonly NotifyChannelConfig[], event: CollabNotifyEvent): Promise<Array<{
        channelId: string;
        status: 'delivered' | 'deduplicated' | 'failed';
        error?: string;
    }>>;
}
