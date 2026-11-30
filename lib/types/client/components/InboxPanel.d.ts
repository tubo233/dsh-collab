import type { RunState } from '../../core/types.js';
export declare function InboxPanel(props: {
    runs: readonly RunState[];
    onOpenStep?: (runId: string, nodeId: string) => void;
}): import("react").JSX.Element;
