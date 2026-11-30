import type { RunState } from '../../core/types.js';
export declare function FlowCanvas(props: {
    run: RunState;
    connected: boolean;
    selectedNodeId: string;
    onSelectNode: (nodeId: string) => void;
}): import("react").JSX.Element;
