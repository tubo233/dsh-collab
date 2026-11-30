export interface WorkerProviderProfile {
    id: string;
    name: string;
    driver: 'codex' | 'claude' | 'openai-compatible';
    baseUrl: string;
    /** Origin bound at the moment user attached a credential; prevents silent endpoint swaps leaking keys. */
    boundOrigin: string;
    credentialId?: string;
    defaultModel?: string;
    mcpAllowlist?: Record<string, {
        command: string;
        args?: string[];
        env?: Record<string, string>;
    }>;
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
export declare function normalizeBaseUrlOrigin(baseUrl: string): string;
export declare function assertOriginBoundCredential(profile: WorkerProviderProfile, secret?: string): string | undefined;
export declare function materializeProviderProfileForAttempt(input: {
    profile: WorkerProviderProfile;
    secret?: string;
    attemptTempDir: string;
}): Promise<{
    env: Record<string, string>;
    tempFiles: string[];
}>;
/**
 * Read-only scan of `~/.cc-switch` extracting ONLY non-secret metadata (`name`, `baseUrl`, `model`).
 * Raw API keys/tokens present in source configs are never returned or persisted.
 */
export declare function importCcSwitchMetadata(ccSwitchDir?: string): Promise<CcSwitchImportedMetadata[]>;
export declare function computeSkillTreeHash(skillDir: string): Promise<string>;
export interface ProjectedSkillHandle {
    targetPath: string;
    backupPath?: string;
    usedCopyFallback: boolean;
    contentHash: string;
}
export declare function projectSkillsIntoWorkspace(input: {
    workspaceDir: string;
    skills: ReadonlyArray<{
        name: string;
        sourceDir: string;
    }>;
    backupRoot: string;
}): Promise<ProjectedSkillHandle[]>;
export declare function restoreProjectedSkills(handles: ReadonlyArray<ProjectedSkillHandle>): Promise<void>;
