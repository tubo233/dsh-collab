import type * as React from 'react';

export interface DshLocaleTranslator {
  (key: string, params?: Record<string, string | number>): string;
}

export interface DshTabInfo {
  sidebar: { isExpanded: boolean; isFullscreen?: boolean };
  panel: { id: string; isFloating: boolean };
  tab: {
    id: string;
    kind: string;
    visible: boolean;
    navigation?: { params?: Record<string, unknown>; revision?: number };
    actions: {
      close(): void;
      openTab(kind: string, options?: Record<string, unknown>): void;
    };
  };
}

export interface DshClientContext {
  effect(cb: () => (() => void) | void, label?: string): () => void;
  inject(services: string[], cb: (ctx: DshClientContext) => void): () => void;
  get<T = unknown>(name: string): T | undefined;
  locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void;
    bind(namespace: string): DshLocaleTranslator;
  };
  slots: {
    inject(slotName: string, cb: () => (() => void) | void): () => void;
    register(
      options: {
        name: string;
        id?: string;
        key?: string;
        order?: number;
        label?: string | (() => string);
        locale?: string;
        inject?: () => Record<string, unknown>;
      },
      Component: React.ComponentType<any>,
    ): () => void;
  };
  sidebarRightTabs?: {
    register(def: {
      id: string;
      kind: string;
      title: () => string;
      keepMounted?: boolean;
      guide?: Array<{ id: string; order?: number; title: () => string; description?: () => string }>;
    }): () => void;
  };
  sidebarRight?: {
    openTab(kind: string, options?: { params?: Record<string, unknown>; paneId?: string; replaceTab?: string }): void;
    isExpanded?(): boolean;
    toggleExpanded?(): void;
    toggleFullscreen?(target?: unknown): void;
  };
  uiConversation?: {
    events: {
      register(def: {
        kind: string;
        target: 'chat';
        match: (event: any) => { id: string; role: 'start' | 'update' } | null;
        start: (context: any, match: any) => any;
        update: (context: any, match: any) => any;
        buildViewNode: (context: any) => any;
      }): () => void;
    };
  };
  uiWorkspace?: {
    openSession(target: string | { parentSessionId: string; childSessionId: string; mode: 'continuable' }): void;
  };
  sessions?: {
    list?(): unknown[];
    open?(sessionId: string): void;
    openSubagent?(addr: { parentSessionId: string; childSessionId: string; mode: string }): void;
    refreshSubagents?(parentSessionId: string): Promise<void>;
    subagentAddress?(childId: string): { parentSessionId: string; childSessionId: string; mode: string } | undefined;
  };
  remote?: {
    $on?(event: string, listener: (...args: unknown[]) => void): () => void;
    session?: {
      modelCatalog?(): Promise<{ ok: boolean; value?: unknown }>;
    };
  };
  modelDirectories?: {
    directoryFor?(sessionId: string): {
      load(): Promise<void>;
      store: { getSnapshot(): unknown; subscribe(fn: () => void): () => void };
    };
  };
  layout?: {
    selectPanel?(id: string | null): void;
    beginNavigation?(): { aborted: boolean };
  };
}
