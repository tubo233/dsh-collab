import type { NodeRuntimeState, PlanNode } from './types.js';
export interface DagBatchColumn {
    columnIndex: number;
    nodeIds: string[];
}
export declare function detectCycles(nodes: readonly PlanNode[]): string[] | null;
/** Longest-path depth from any root (column 0 = no dependencies). */
export declare function computeLongestPathDepths(nodes: readonly PlanNode[]): Map<string, number>;
export declare function layoutBatchColumns(nodes: readonly PlanNode[]): DagBatchColumn[];
export declare function computeReadyNodeIds(nodes: readonly PlanNode[], runtime: Record<string, NodeRuntimeState>): string[];
/** Transitive closure of downstream nodes that still have status 'planned' or 'ready'. */
export declare function computeDownstreamBlockedIds(failedNodeId: string, nodes: readonly PlanNode[], runtime: Record<string, NodeRuntimeState>): string[];
