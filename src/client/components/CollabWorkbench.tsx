import { useState, useSyncExternalStore } from 'react';
import { layoutBatchColumns } from '../../core/dag.js';
import { computePlanFreezeHash } from '../../core/schema.js';
import { agentInitials, nodeVisual, threeQuestions, typeKeyOf, typeLabelZh } from '../../core/ui-rules.js';
import type { DshLocaleTranslator, DshTabInfo } from '../../types/dsh-client.js';
import { approveRunAction, getCollabSnapshot, selectRun, subscribeCollabStore } from '../store.js';

export function CollabWorkbench(props: {
  t: DshLocaleTranslator;
  useTabInfo?: () => DshTabInfo;
}) {
  const snap = useSyncExternalStore(subscribeCollabStore, getCollabSnapshot);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tabInfo = props.useTabInfo?.();
  const paramRunId = typeof tabInfo?.tab?.navigation?.params?.runId === 'string'
    ? tabInfo.tab.navigation.params.runId
    : null;
  const activeRunId = paramRunId ?? snap.selectedRunId ?? snap.runs[0]?.runId ?? null;
  const run = snap.runs.find((r) => r.runId === activeRunId) ?? null;

  if (!run) {
    return (
      <div className="dsh-collab-root" style={{ padding: 16 }}>
        <div className="dsh-collab-card">
          <strong>{props.t('empty.title')}</strong>
          <p style={{ margin: 0 }}>{props.t('empty.desc')}</p>
        </div>
      </div>
    );
  }

  const q = threeQuestions(run);
  const cols = layoutBatchColumns(run.plan.nodes);
  const activeNode = run.plan.nodes.find((n) => n.id === selectedNodeId) ?? run.plan.nodes[0]!;
  const activeNodeRt = run.nodes[activeNode.id];
  const activeAttemptId = activeNodeRt?.activeAttemptId ?? activeNodeRt?.attemptIds.at(-1);
  const transcript = activeAttemptId ? (snap.transcripts[activeAttemptId] ?? []) : [];

  return (
    <div className="dsh-collab-root" style={{ padding: 12, gap: 12 }}>
      {!snap.connected && (
        <div className="dsh-collab-card" role="status">
          {props.t('status.disconnected')}
        </div>
      )}

      {snap.runs.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {snap.runs.map((r) => (
            <button
              key={r.runId}
              type="button"
              className={r.runId === run.runId ? 'dsh-collab-btn-primary' : 'dsh-collab-btn-ghost'}
              onClick={() => selectRun(r.runId)}
            >
              {r.runId}
            </button>
          ))}
        </div>
      )}

      <div className="dsh-collab-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong>{run.plan.goal}</strong>
          {run.status === 'awaiting_approval' && !run.approvedByUser && (
            <button
              type="button"
              className="dsh-collab-btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await approveRunAction({
                  runId: run.runId,
                  planHash: run.planHash ?? computePlanFreezeHash(run.plan),
                  expectedRevision: run.revision,
                });
                setBusy(false);
              }}
            >
              {props.t('card.approveBtn')}
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
          <div><strong>{props.t('q.doing')}</strong><div>{q.whatDoing}</div></div>
          <div><strong>{props.t('q.stuck')}</strong><div>{q.whereStuck}</div></div>
          <div><strong>{props.t('q.needMe')}</strong><div>{q.needMe}</div></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', flex: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1 }}>
          {cols.map((col) => (
            <div key={col.columnIndex} style={{ minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, opacity: 0.75 }}>
                第 {col.columnIndex + 1} 批{col.nodeIds.length > 1 ? ` · ${col.nodeIds.length} 步同时跑` : ''}
              </div>
              {col.nodeIds.map((nid) => {
                const pNode = run.plan.nodes.find((n) => n.id === nid)!;
                const rt = run.nodes[nid]!;
                const tKey = typeKeyOf(pNode);
                const vis = nodeVisual(rt.status, snap.connected);
                return (
                  <button
                    key={nid}
                    type="button"
                    aria-pressed={activeNode.id === nid}
                    className={`dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? ' blink' : ''}`}
                    onClick={() => setSelectedNodeId(nid)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span>{typeLabelZh(pNode)}</span>
                      <span>{vis.labelZh}</span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{pNode.title}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 4 }}>
                      <span className="dsh-collab-badge">{agentInitials(rt.assignment.agent)}</span>
                      <span>{rt.assignment.agent} · {rt.assignment.model}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="dsh-collab-card" style={{ width: 320, flexShrink: 0, overflowY: 'auto' }}>
          <strong>{activeNode.title}</strong>
          <div style={{ fontSize: 12 }}>{activeNode.brief}</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            执行日志（{transcript.length} 条）
          </div>
          {transcript.map((item) => (
            <div key={item.offset} style={{ fontSize: 12, borderTop: '1px solid var(--border)', paddingTop: 4 }}>
              <code>[{item.kind}]</code> {item.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
