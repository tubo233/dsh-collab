export interface RepoLockRecord {
    ownerId: string;
    epoch: number;
    host: string;
    pid: number;
    processStartTime: string | null;
    runId: string;
    repoCommonDir: string;
    acquiredAt: string;
}
export declare function resolvePhysicalRepoIdentity(workspacePath: string): Promise<{
    isGit: boolean;
    repoCommonDir: string;
    repoKeyHash: string;
}>;
export declare function getProcessStartTime(pid: number): Promise<string | null>;
export declare function isPidAlive(pid: number): boolean;
export declare class PhysicalRepoLockManager {
    readonly locksRoot: string;
    constructor(locksRoot?: string);
    private lockDir;
    private lockFile;
    readOwner(repoKeyHash: string): Promise<RepoLockRecord | null>;
    acquire(input: {
        repoKeyHash: string;
        repoCommonDir: string;
        ownerId: string;
        runId: string;
    }): Promise<RepoLockRecord>;
    release(repoKeyHash: string, ownerId: string, epoch: number): Promise<void>;
}
