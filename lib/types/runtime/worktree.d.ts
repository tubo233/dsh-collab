import type { FileChangeRecord } from './verify.js';
export type DirtyWorkspacePolicy = 'commit' | 'stash' | 'bring-along';
export declare function isGitRepository(dir: string): Promise<boolean>;
export declare function ensureInfoExclude(repoPath: string): Promise<void>;
export declare function getRepoStatusPorcelain(repoPath: string): Promise<string>;
export declare function initializeIntegrationBranch(input: {
    repoPath: string;
    integrationBranch: string;
    dirtyPolicy?: DirtyWorkspacePolicy;
}): Promise<{
    baseOid: string;
    broughtAlongDirty: boolean;
}>;
export declare function isBranchCheckedOutAnywhere(repoPath: string, branchName: string): Promise<boolean>;
export interface ProvisionedWorktree {
    worktreePath: string;
    realWorktreePath: string;
    attemptBranch: string;
    sentinelPath: string;
}
export declare function provisionStepWorktree(input: {
    repoPath: string;
    runId: string;
    nodeId: string;
    attemptId: string;
    baseOid: string;
    briefMarkdown: string;
    worktreesRoot?: string;
}): Promise<ProvisionedWorktree>;
/**
 * Checks every directory/file inside worktree for symlink or Windows junction escapes
 * whose realpath leaves `realWorktreePath`.
 */
export declare function findEscapingLinks(realWorktreePath: string): Promise<string[]>;
export declare function collectWorktreeChanges(worktreePath: string): Promise<FileChangeRecord[]>;
/**
 * Stages and commits candidate changes on the attempt branch while hard-excluding `.collab-node/**`.
 */
export declare function commitWorktreeCandidate(input: {
    worktreePath: string;
    nodeId: string;
    attemptId: string;
}): Promise<{
    candidateOid: string;
    changes: FileChangeRecord[];
}>;
/**
 * Merges `candidateOid` onto `expectedOldOid` inside a scheduler-private detached worktree,
 * runs `verifyMergedTree(detachedPath)`, and ONLY if verification passes publishes `refs/heads/<integrationBranch>` via CAS!
 */
export declare function mergeVerifyAndPublishCAS(input: {
    repoPath: string;
    runId: string;
    integrationBranch: string;
    candidateOid: string;
    expectedOldOid: string;
    verifyMergedTree: (detachedPath: string) => Promise<{
        passed: boolean;
        summary: string;
    }>;
    worktreesRoot?: string;
}): Promise<{
    publishedOid: string;
}>;
export declare function removeStepWorktree(repoPath: string, wt: ProvisionedWorktree): Promise<void>;
