import type { DshLocaleTranslator } from '../../types/dsh-client.js';
export declare function ChatRunCard(props: {
    node: {
        id: string;
        data?: {
            runId?: string;
        };
    };
    t: DshLocaleTranslator;
    openWorkbench: (runId?: string) => void;
}): import("react").JSX.Element;
