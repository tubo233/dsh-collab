import { useState, useSyncExternalStore } from 'react';
import type { DshLocaleTranslator, DshTabInfo } from '../../types/dsh-client.js';
import { getCollabSnapshot, selectRun, subscribeCollabStore } from '../store.js';
import { ComposePanel } from './ComposePanel.js';
import { InboxPanel } from './InboxPanel.js';
import { PlanReviewPanel } from './PlanReviewPanel.js';
import { RunFlowPanel } from './RunFlowPanel.js';

type StageTab = 'auto' | 'inbox' | 'compose';

export function CollabWorkbench(props: {
  t: DshLocaleTranslator;
  useTabInfo?: () => DshTabInfo;
}) {
  const snap = useSyncExternalStore(subscribeCollabStore, getCollabSnapshot);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<StageTab>('auto');

  const tabInfo = props.useTabInfo?.();
  const paramRunId = typeof tabInfo?.tab?.navigation?.params?.runId === 'string'
    ? tabInfo.tab.navigation.params.runId
    : null;
  const activeRunId = paramRunId ?? snap.selectedRunId ?? snap.runs[0]?.runId ?? null;
  const run = snap.runs.find((r) => r.runId === activeRunId) ?? null;

  const inboxCount = snap.runs.reduce((acc, r) => {
    const waitingNodes = Object.values(r.nodes).filter((n) => n.status === 'waiting_human').length;
    const pendingGate = (r.status === 'awaiting_approval' && !r.approvedByUser) || r.status === 'awaiting_acceptance' ? 1 : 0;
    return acc + waitingNodes + pendingGate;
  }, 0);

  return (
    <div className="dsh-collab-root" style={{ padding: 12, gap: 10 }}>
      {!snap.connected && (
        <div className="dsh-collab-card" role="status">
          {props.t('status.disconnected')}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={viewTab === 'auto' ? 'dsh-collab-btn-primary' : 'dsh-collab-btn-ghost'}
            onClick={() => setViewTab('auto')}
          >
            {run && run.status === 'awaiting_approval' && !run.approvedByUser ? props.t('stage.review') : props.t('stage.run')}
          </button>
          <button
            type="button"
            className={viewTab === 'inbox' ? 'dsh-collab-btn-primary' : 'dsh-collab-btn-ghost'}
            onClick={() => setViewTab('inbox')}
          >
            {props.t('stage.inbox')} ({inboxCount})
          </button>
          <button
            type="button"
            className={viewTab === 'compose' ? 'dsh-collab-btn-primary' : 'dsh-collab-btn-ghost'}
            onClick={() => setViewTab('compose')}
          >
            {props.t('stage.agents')}
          </button>
        </div>

        {snap.runs.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {snap.runs.map((r) => (
              <button
                key={r.runId}
                type="button"
                className={r.runId === run?.runId ? 'dsh-collab-btn-primary' : 'dsh-collab-btn-ghost'}
                onClick={() => {
                  selectRun(r.runId);
                  setViewTab('auto');
                }}
              >
                {r.runId}
              </button>
            ))}
          </div>
        )}
      </div>

      {viewTab === 'inbox' ? (
        <InboxPanel
          runs={snap.runs}
          onOpenStep={(rId, nId) => {
            selectRun(rId);
            setSelectedNodeId(nId);
            setViewTab('auto');
          }}
        />
      ) : viewTab === 'compose' || !run ? (
        <ComposePanel t={props.t} catalog={snap.catalog} />
      ) : run.status === 'awaiting_approval' && !run.approvedByUser ? (
        <PlanReviewPanel t={props.t} run={run} catalog={snap.catalog} />
      ) : (
        <RunFlowPanel
          t={props.t}
          run={run}
          catalog={snap.catalog}
          connected={snap.connected}
          lastTicker={snap.lastTicker}
          selectedNodeId={selectedNodeId && run.nodes[selectedNodeId] ? selectedNodeId : run.plan.nodes[0]!.id}
          onSelectNode={setSelectedNodeId}
          transcripts={snap.transcripts}
        />
      )}
    </div>
  );
}
