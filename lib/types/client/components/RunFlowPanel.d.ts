import type { ModelCatalogEntry, RunState } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
export declare function RunFlowPanel(props: {
    t: DshLocaleTranslator;
    run: RunState;
    catalog: readonly ModelCatalogEntry[];
    connected: boolean;
    lastTicker: string | null;
    selectedNodeId: string;
    onSelectNode: (nodeId: string) => void;
    transcripts: Record<string, Array<{
        offset: number;
        kind: string;
        text: string;
        timestamp: string;
    }>>;
}): import("react").JSX.Element;
