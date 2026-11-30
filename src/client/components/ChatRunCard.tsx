import { useState, useSyncExternalStore } from 'react';
import { computePlanFreezeHash } from '../../core/schema.js';
import { threeQuestions } from '../../core/ui-rules.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
import { approveRunAction, getCollabSnapshot, selectRun, subscribeCollabStore } from '../store.js';

export function ChatRunCard(props: {
  node: { id: string; data?: { runId?: string } };
  t: DshLocaleTranslator;
  openWorkbench: (runId?: string) => void;
}) {
  const snap = useSyncExternalStore(subscribeCollabStore, getCollabSnapshot);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const runId = props.node?.data?.runId ?? props.node?.id;
  const run = snap.runs.find((r) => r.runId === runId);

  if (!run) {
    return (
      <div className="dsh-collab-root">
        <div className="dsh-collab-card">
          <strong>{props.t('run.title')}</strong>
          <span>{props.t('empty.desc')}</span>
        </div>
      </div>
    );
  }

  const q = threeQuestions(run);
  const planHash = run.planHash ?? computePlanFreezeHash(run.plan);
  const awaiting = run.status === 'awaiting_approval' && !run.approvedByUser;

  const handleApprove = async () => {
    setBusy(true);
    setErr(null);
    const res = await approveRunAction({
      runId: run.runId,
      planHash,
      expectedRevision: run.revision,
    });
    setBusy(false);
    if (!res.ok) setErr(res.error ?? 'Error');
  };

  return (
    <div className="dsh-collab-root">
      <div className="dsh-collab-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong>{run.plan.goal}</strong>
          <span>{awaiting ? props.t('card.awaitingApproval') : props.t('card.approved')}</span>
        </div>
        <div style={{ fontSize: 12, opacity: 0.85 }}>
          <div>{props.t('q.doing')}：{q.whatDoing}</div>
          <div>{props.t('q.stuck')}：{q.whereStuck}</div>
          <div>{props.t('q.needMe')}：{q.needMe}</div>
        </div>
        {err && <div style={{ fontSize: 12 }}>{err}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          {awaiting && (
            <button type="button" className="dsh-collab-btn-primary" disabled={busy} onClick={handleApprove}>
              {props.t('card.approveBtn')}
            </button>
          )}
          <button
            type="button"
            className="dsh-collab-btn-ghost"
            onClick={() => {
              selectRun(run.runId);
              props.openWorkbench(run.runId);
            }}
          >
            {props.t('card.openFlow')}
          </button>
        </div>
      </div>
    </div>
  );
}
