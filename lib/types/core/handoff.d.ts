import type { AttemptRecord, PlanNode } from './types.js';
/**
 * Redacts raw, base64, URL-encoded, and hex representations of any known secret
 * on line-buffered text before writing events, logs, transcripts, or bundles.
 */
export declare function redactSecrets(text: string, secrets: readonly string[]): string;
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
export declare function assembleHandoffBundle(input: HandoffBundleInput): string;
