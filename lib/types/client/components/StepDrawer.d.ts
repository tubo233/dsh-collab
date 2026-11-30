import type { ModelCatalogEntry, NodeRuntimeState, PlanNode, RunState } from '../../core/types.js';
export declare function StepDrawer(props: {
    run: RunState;
    node: PlanNode;
    nodeState: NodeRuntimeState;
    catalog: readonly ModelCatalogEntry[];
    transcript: ReadonlyArray<{
        offset: number;
        kind: string;
        text: string;
        timestamp: string;
    }>;
}): import("react").JSX.Element;
