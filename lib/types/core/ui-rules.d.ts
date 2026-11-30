import type { NodeKind, NodeStatus, RunState, TaskType } from './types.js';
export type UiTypeKey = 'plan' | 'impl' | 'test' | 'review' | 'docs' | 'check' | 'human';
export interface NodeVisualSpec {
    className: 'idle' | 'run' | 'wait' | 'human' | 'done' | 'fail' | 'skip';
    labelZh: string;
    labelEn: string;
    blink: boolean;
    badgeIcon: 'none' | 'hourglass' | 'hand' | 'broken-link' | 'check' | 'cross';
}
export declare function typeKeyOf(node: {
    kind: NodeKind;
    taskType: TaskType;
}): UiTypeKey;
export declare function typeLabelZh(node: {
    kind: NodeKind;
    taskType: TaskType;
}): string;
export declare function nodeVisual(status: NodeStatus, connected?: boolean): NodeVisualSpec;
export declare function agentInitials(name: string): string;
export interface ThreeQuestionsSummary {
    whatDoing: string;
    whereStuck: string;
    needMe: string;
}
export declare function threeQuestions(run: RunState): ThreeQuestionsSummary;
