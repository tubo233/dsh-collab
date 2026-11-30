import type { WorkflowTemplate } from '../core/types.js';
import type { DomainEvent, TranscriptItem } from './event-store.js';
export declare const MAX_REMOTE_TEMPLATE_BYTES = 1048576;
export declare function readOrInitProjectContext(workspacePath: string): Promise<{
    path: string;
    content: string;
    created: boolean;
}>;
/**
 * Checks whether an IPv4/IPv6 address belongs to loopback, private, link-local,
 * carrier-grade NAT, unspecified, or cloud metadata networks (SSRF protection).
 */
export declare function isPrivateOrReservedIp(ipRaw: string): boolean;
export declare function parseAndValidateWorkflowTemplate(rawJson: string, opts?: {
    allowRemoteCommands?: boolean;
    sourceUrl?: string;
}): WorkflowTemplate;
export declare function assertSafeHttpsRemoteUrl(rawUrl: string, resolveDns?: (host: string) => Promise<Array<{
    address: string;
}>>): Promise<{
    url: URL;
    pinnedAddress: string;
}>;
export declare function fetchRemoteWorkflowTemplate(rawUrl: string, opts?: {
    allowRemoteCommands?: boolean;
    maxRedirects?: number;
    resolveDns?: (host: string) => Promise<Array<{
        address: string;
    }>>;
}): Promise<WorkflowTemplate>;
export interface ZipEntryInput {
    name: string;
    content: Buffer;
}
export declare function createZipBuffer(entries: readonly ZipEntryInput[]): Promise<Buffer>;
export declare function readZipEntriesSafe(zipBuf: Buffer, opts?: {
    maxEntryBytes?: number;
    maxTotalBytes?: number;
}): Promise<Array<{
    name: string;
    content: Buffer;
}>>;
export declare function exportRunBundle(input: {
    runDir: string;
    outBundlePath: string;
    secrets?: readonly string[];
}): Promise<{
    entries: string[];
}>;
export declare function importRunBundle(input: {
    bundlePath: string;
    targetDir: string;
}): Promise<{
    runId: string;
    readOnlyReplay: true;
    importedFiles: string[];
}>;
export type { DomainEvent, TranscriptItem };
