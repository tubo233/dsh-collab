import type { DshClientContext } from '../types/dsh-client.js';
import { ChatRunCard } from './components/ChatRunCard.js';
import { CollabWorkbench } from './components/CollabWorkbench.js';
import { SettingsSection } from './components/SettingsSection.js';
import { COLLAB_LOCALE_NS, en, zh } from './locales.js';

export const COLLAB_TAB_ID = 'dsh-collab/run-panel';
export const COLLAB_TAB_KIND = 'dsh-collab-run';

export const inject = ['uiConversation', 'slots', 'locale'];

const collabRunCardDefinition = {
  kind: 'dsh-collab-run',
  target: 'chat' as const,
  match(event: { type?: string; data?: { name?: string; callId?: unknown; message?: { source?: { kind?: string; callId?: unknown } } } }) {
    if (event.type === 'tool/call' && event.data?.name === 'collab_propose_plan') {
      return { id: String(event.data.callId), role: 'start' as const };
    }
    if (event.type === 'tool/result' && event.data?.message?.source?.kind === 'tool') {
      return { id: String(event.data.message.source.callId), role: 'update' as const };
    }
    return null;
  },
  start(_ctx: unknown, match: { event?: { data?: { arguments?: unknown } } }) {
    return {
      runId: undefined as string | undefined,
      arguments: match.event?.data?.arguments,
    };
  },
  update(context: { state: Record<string, unknown> }, match: { event?: { type?: string; data?: { message?: { content?: Array<{ type?: string; text?: string }> } } } }) {
    if (match.event?.type === 'tool/result') {
      const txt = match.event.data?.message?.content?.find((c) => c.type === 'text')?.text;
      if (txt) {
        try {
          const parsed = JSON.parse(txt) as { runId?: string };
          if (parsed.runId) return { ...context.state, runId: parsed.runId };
        } catch {
          // ignore non-json tool result
        }
      }
    }
    return context.state;
  },
  buildViewNode(context: { key: string; id: string; start?: { event: { seq: number }; location: unknown }; state: Record<string, unknown> }) {
    if (!context.start) return null;
    return {
      key: context.key,
      kind: 'dsh-collab-run',
      id: context.id,
      target: 'chat',
      anchorSeq: context.start.event.seq,
      location: context.start.location,
      visibility: 'visible',
      data: context.state,
    };
  },
};

export function apply(ctx: DshClientContext): void {
  ctx.effect(() => ctx.locale.register(COLLAB_LOCALE_NS, { zh, en }), 'dsh-collab: locale');

  let sidebarRightRef: DshClientContext['sidebarRight'];
  const openWorkbench = (runId?: string) => {
    sidebarRightRef?.openTab(COLLAB_TAB_KIND, runId ? { params: { runId } } : undefined);
  };

  ctx.uiConversation?.events.register(collabRunCardDefinition);

  ctx.slots.inject('conversation.chat.node', () =>
    ctx.slots.register(
      {
        name: 'conversation.chat.node',
        key: 'dsh-collab-run',
        locale: COLLAB_LOCALE_NS,
        inject: () => ({ openWorkbench }),
      },
      ChatRunCard,
    ),
  );

  ctx.inject(['sidebarRight', 'sidebarRightTabs'], (native) => {
    sidebarRightRef = native.sidebarRight;
    const t = native.locale.bind(COLLAB_LOCALE_NS);

    native.effect(() => {
      if (!native.sidebarRightTabs) return;
      return native.sidebarRightTabs.register({
        id: COLLAB_TAB_ID,
        kind: COLLAB_TAB_KIND,
        keepMounted: true,
        title: () => t('run.title'),
        guide: [
          {
            id: 'collab-runs',
            order: 40,
            title: () => t('run.open'),
          },
        ],
      });
    }, 'dsh-collab: sidebarRightTabs');

    native.slots.inject('conversation.session.header.actions', () =>
      native.slots.register(
        {
          name: 'conversation.session.header.actions',
          id: 'dsh-collab-header-entry',
          order: 45,
          locale: COLLAB_LOCALE_NS,
          inject: () => ({ openWorkbench }),
        },
        ({ openWorkbench: open }: { openWorkbench: () => void }) => (
          <button type="button" className="dsh-collab-btn-ghost" onClick={() => open()}>
            {t('run.headerAction')}
          </button>
        ),
      ),
    );

    native.slots.inject('sidebar.right.pane.tab', () => {
      const dispose = native.slots.register(
        {
          name: 'sidebar.right.pane.tab',
          key: COLLAB_TAB_ID,
          locale: COLLAB_LOCALE_NS,
        },
        CollabWorkbench,
      );
      return () => {
        sidebarRightRef = undefined;
        dispose();
      };
    });

    native.slots.inject('settings.section', () =>
      native.slots.register(
        {
          name: 'settings.section',
          id: 'dsh-collab-settings',
          order: 65,
          locale: COLLAB_LOCALE_NS,
          label: () => t('stage.settings'),
        },
        SettingsSection,
      ),
    );
  });
}
