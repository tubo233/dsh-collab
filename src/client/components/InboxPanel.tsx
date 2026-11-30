import type { RunState } from '../../core/types.js';
import { resolveHumanAction, selectRun } from '../store.js';

export function InboxPanel(props: {
  runs: readonly RunState[];
  onOpenStep?: (runId: string, nodeId: string) => void;
}) {
  const waitingItems = props.runs.flatMap((run) =>
    Object.values(run.nodes)
      .filter((n) => n.status === 'waiting_human')
      .map((n) => ({
        run,
        nodeState: n,
        planNode: run.plan.nodes.find((p) => p.id === n.nodeId)!,
      })),
  );

  const awaitingApprovalRuns = props.runs.filter((r) => r.status === 'awaiting_approval' && !r.approvedByUser);
  const awaitingAcceptanceRuns = props.runs.filter((r) => r.status === 'awaiting_acceptance');

  if (waitingItems.length === 0 && awaitingApprovalRuns.length === 0 && awaitingAcceptanceRuns.length === 0) {
    return (
      <div className="dsh-collab-card">
        <strong>待我处理（0）</strong>
        <div style={{ fontSize: 12, color: 'var(--text-2)' }}>目前没有需要人工审批、会诊或验收的协作事项。</div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {awaitingApprovalRuns.map((r) => (
        <div key={r.runId} className="dsh-collab-banner-human">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>待批准方案：{r.plan.goal}</strong>
            <button
              type="button"
              className="dsh-collab-btn-primary"
              onClick={() => selectRun(r.runId)}
            >
              去审方案
            </button>
          </div>
          <div style={{ fontSize: 12 }}>{r.runId} · 共 {r.plan.nodes.length} 个步骤</div>
        </div>
      ))}

      {waitingItems.map(({ run, nodeState, planNode }) => (
        <div key={`${run.runId}:${nodeState.nodeId}`} className="dsh-collab-banner-human">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong>需要处理：{planNode?.title ?? nodeState.nodeId}</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="dsh-collab-btn-primary"
                onClick={() => resolveHumanAction({ runId: run.runId, nodeId: nodeState.nodeId, action: 'retry' })}
              >
                继续重跑
              </button>
              {props.onOpenStep && (
                <button
                  type="button"
                  className="dsh-collab-btn-ghost"
                  onClick={() => props.onOpenStep?.(run.runId, nodeState.nodeId)}
                >
                  查看详情
                </button>
              )}
            </div>
          </div>
          <div style={{ fontSize: 12 }}>{nodeState.waitingReason ?? '该步骤已暂停，等待你的决策。'}</div>
        </div>
      ))}

      {awaitingAcceptanceRuns.map((r) => (
        <div key={`acc:${r.runId}`} className="dsh-collab-card" style={{ borderColor: 'var(--ok)' }}>
          <strong>待终验收：{r.plan.goal}</strong>
          <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
            集成分支 {r.integrationBranch} 已完成所有步骤，请在主对话中查看主持人汇总报告。
          </div>
        </div>
      ))}
    </div>
  );
}
