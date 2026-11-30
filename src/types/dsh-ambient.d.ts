// Ambient module declarations (no top-level import/export so TypeScript loads globally)
declare module '@deepseek-ai/dsh-llm' {
  export function createUserMessage(input: {
    content: import('./dsh-host.js').DshContentBlock[];
    source: { kind: string; [key: string]: unknown };
  }): import('./dsh-host.js').DshMessage;
  export function ReasoningEffortId(id: string): string;
}

declare module '@deepseek-ai/dsh-tools' {
  export function defineTool(
    def: import('./dsh-host.js').DshToolDefinition,
  ): import('./dsh-host.js').DshToolDefinition;
}

declare module '@deepseek-ai/dsh-credentials' {
  export function credentialRef(name: string): unknown;
  export function credentialKey(scope: string, id: string): unknown;
}

declare module '@deepseek-ai/schemastery' {
  export interface SchemaNode {
    default(value: unknown): SchemaNode;
    min(n: number): SchemaNode;
    required(): SchemaNode;
  }
  const z: {
    object(shape: Record<string, unknown>): SchemaNode;
    string(): SchemaNode;
    boolean(): SchemaNode;
    natural(): SchemaNode;
    union(variants: unknown[]): SchemaNode;
    const(val: unknown): SchemaNode;
    array(item: unknown): SchemaNode;
    dict(val: unknown): SchemaNode;
  };
  export default z;
}
