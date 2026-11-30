import type { IncomingMessage, ServerResponse } from 'node:http';

export interface DshContentBlock {
  type: 'text' | string;
  text?: string;
  [key: string]: unknown;
}

export interface DshMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system' | 'tool' | 'developer';
  content: DshContentBlock[];
  source: {
    kind: string;
    [key: string]: unknown;
  };
}

export interface DshSession {
  id: string;
  header: {
    version?: number;
    id: string;
    cwd?: string;
    parentSession?: string;
    [key: string]: unknown;
  };
  ownEvents?(): unknown[];
  events?: unknown[];
}

export interface DshAgent {
  id: string;
  status: 'idle' | 'running' | string;
  session: DshSession;
  ctx: DshHostContext;
  steer(message: DshMessage): void;
  followup(message: DshMessage): void;
  whenIdle(): Promise<void>;
}

export interface DshToolExec {
  agent?: DshAgent;
  signal: AbortSignal;
}

export interface DshToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute(args: Record<string, unknown>, exec: DshToolExec): Promise<unknown> | unknown;
}

export interface DshCommandInvocation {
  rawInput: string;
  agent: DshAgent;
}

export interface DshCommandDefinition {
  name: string;
  description: string;
  input?: { hint?: string };
  handler(invocation: DshCommandInvocation): { kind: 'success' | 'error'; text: string };
}

export interface DshLlmProviderInfo {
  id: string;
  name: string;
}

export interface DshLlmConfigurableProvider {
  provider: string;
  displayName: string;
  settingsNs: string;
  settingsPath: readonly string[];
  declared?: boolean;
  defaultBaseURL?: string;
  baseURLEnv?: readonly string[];
  error?: string;
}

export interface DshLlmModelInfo {
  provider: string;
  id: string;
  name?: string;
  description?: string;
  input?: string[];
}

export interface DshLlmResolvedModelInfo {
  provider: string;
  id: string;
  name?: string;
  context?: { contextWindow?: number };
  reasoning?: {
    efforts: Array<{ id: string; name?: string }>;
    defaultEffort?: string;
  };
}

export interface DshSubagentActivationResult {
  childId: string;
  result: Promise<unknown>;
  dispose?: () => void;
}

export interface DshWebRoute {
  kind: 'exact' | 'prefix';
  path: string;
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void;
}

export interface DshHostContext {
  effect(cb: () => (() => void) | void, label?: string): () => void;
  on(event: string, listener: (...args: any[]) => unknown): () => void;
  inject(services: string[], cb: (ctx: DshHostContext) => void): () => void;
  get<T = unknown>(serviceName: string): T | undefined;
  logger: {
    info(msg: string, ...args: unknown[]): void;
    warn(msg: string, ...args: unknown[]): void;
    error(msg: string, ...args: unknown[]): void;
    debug?(msg: string, ...args: unknown[]): void;
  };
  tools: {
    register(def: DshToolDefinition): () => void;
    restrict(filter: { allow?: string[]; deny?: string[] }): () => void;
    list?(): Array<{ name: string }>;
  };
  commands?: {
    register(def: DshCommandDefinition): () => void;
  };
  systemPrompt: {
    section(def: {
      name: string;
      order: number;
      text: string | ((ctx: { agent?: DshAgent }) => string);
    }): () => void;
    getSectionOrder?(name: string): number;
  };
  agents: {
    get(id: string): DshAgent | undefined;
    list(): DshAgent[];
  };
  llm?: {
    listProviders(): DshLlmProviderInfo[];
    listConfigurableProviders?(): DshLlmConfigurableProvider[];
    listModels(provider: string): Promise<DshLlmModelInfo[]>;
    resolveModelInfo?(provider: string, model: string, signal?: AbortSignal): Promise<DshLlmResolvedModelInfo>;
  };
  subagents?: {
    getProvider?(name: string): { capabilities?: Record<string, boolean>; prepareContinuable?: unknown } | undefined;
    list?(): string[];
    startActivation?(spec: {
      provider: string;
      label: string;
      childId?: string;
      request: {
        parent: DshAgent;
        cwd?: string;
        prompt: DshContentBlock[];
        agentOptions?: {
          provider?: string;
          model?: string;
          reasoningEffort?: string;
        };
      };
      signal: AbortSignal;
      delivery: 'parent' | 'caller';
    }): Promise<DshSubagentActivationResult>;
    registerContinuableSetup?(cb: (childCtx: DshHostContext & { agent?: DshAgent }) => (() => void) | void): void;
  };
  credentials?: {
    describe?(ref: unknown): Promise<{ configured: boolean; source?: string; writable?: boolean }>;
    resolve?(ref: unknown): Promise<{ value: string; source: string } | undefined>;
    set?(ref: unknown, value: string): Promise<void>;
    unset?(ref: unknown): Promise<void>;
    describeRecord?(key: unknown): Promise<{ configured: boolean; kind?: string; writable?: boolean }>;
  };
  settings?: {
    describe?(opts?: { redactSecrets?: boolean }): Record<string, unknown>;
  };
  webServer?: {
    register(route: DshWebRoute): () => void;
    protocol?: string;
    port?: number;
    getOrigin?(): string;
  };
  connection?: {
    admit?(req: IncomingMessage): { rejection?: number; peer?: { principal?: string } };
    requestRejection?(req: IncomingMessage): number | undefined;
  };
}

export interface DshHostContextSnapshot {
  readonly version?: string;
}
