import type { ModelCatalogEntry, PlanNode, PlanSpec } from './types.js';
export interface PlanValidationError {
    path: string;
    message: string;
}
export interface PlanValidationResult {
    valid: boolean;
    errors: PlanValidationError[];
    softWarnings: string[];
}
/** Pure-TS SHA-256 over UTF-8 bytes so src/core keeps zero node:* imports. */
export declare function sha256Hex(input: string): string;
/** Contract hash frozen upon user approval (structure, briefs, permissions, acceptance, commands, protectedPaths). */
export declare function computePlanFreezeHash(plan: PlanSpec): string;
export declare function validatePlanSpec(plan: PlanSpec, catalog?: readonly ModelCatalogEntry[], previousPlan?: PlanSpec): PlanValidationResult;
/** Build a normalized PlanSpec from manual step-by-step user input (all pinnedByUser=true). */
export declare function buildManualPlan(input: {
    goal: string;
    steps: Array<{
        id?: string;
        title: string;
        brief: string;
        dependsOn?: string[];
        taskType?: PlanNode['taskType'];
        agent: string;
        provider: string;
        model: string;
        effort: string | null;
        permission?: PlanNode['permission'];
        writeScope?: string[];
    }>;
    protectedPaths?: string[];
}): PlanSpec;
