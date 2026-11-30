import type { ModelCatalogEntry } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
export declare function ComposePanel(props: {
    t: DshLocaleTranslator;
    catalog: readonly ModelCatalogEntry[];
}): import("react").JSX.Element;
