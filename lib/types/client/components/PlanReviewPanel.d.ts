import type { ModelCatalogEntry, RunState } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
export declare function PlanReviewPanel(props: {
    t: DshLocaleTranslator;
    run: RunState;
    catalog: readonly ModelCatalogEntry[];
}): import("react").JSX.Element;
