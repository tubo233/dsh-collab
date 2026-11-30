import { threeQuestions } from '../../core/ui-rules.js';
import type { ModelCatalogEntry, RunState } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
import { pauseRunAction, resumeRunAction } from '../store.js';
import { FlowCanvas } from './FlowCanvas.js';
import { StepDrawer } from './StepDrawer.js';

export function RunFlowPanel(props: {
  t: DshLocaleTranslator;
  run: RunState;
  catalog: readonly ModelCatalogEntry[];
  connected: boolean;
  lastTicker: string | null;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  transcripts: Record<string, Array<{ offset: number; kind: string; text: string; timestamp: string }>>;
}) {
  const { run, catalog, connected, lastTicker, selectedNodeId, onSelectNode, transcripts } = props;
  const q = threeQuestions(run);
  const activeNode = run.plan.nodes.find((n) => n.id === selectedNodeId) ?? run.plan.nodes[0]!;
  const activeNodeRt = run.nodes[activeNode.id]!;
  const activeAttemptId = activeNodeRt.activeAttemptId ?? activeNodeRt.attemptIds.at(-1);
  const transcript = activeAttemptId ? (transcripts[activeAttemptId] ?? []) : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div className="dsh-collab-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 15 }}>{run.plan.goal}</strong>
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
              {run.runId} · 状态 {run.status} · 估算花费 ${run.totalEstimatedSpendUsd.toFixed(3)}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {run.status === 'running' && !run.paused && (
              <button
                type="button"
                className="dsh-collab-btn-ghost"
                onClick={() => pauseRunAction(run.runId)}
              >
                暂停调度
              </button>
            )}
            {(run.paused || run.status === 'needs_attention') && (
              <button
                type="button"
                className="dsh-collab-btn-primary"
                onClick={() => resumeRunAction(run.runId)}
              >
                恢复执行
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
          <div><strong>{props.t('q.doing')}</strong><div>{q.whatDoing}</div></div>
          <div><strong>{props.t('q.stuck')}</strong><div>{q.whereStuck}</div></div>
          <div><strong>{props.t('q.needMe')}</strong><div>{q.needMe}</div></div>
        </div>
      </div>

      <div className="dsh-collab-ticker" aria-live="polite">
        {lastTicker ?? `集成分支：${run.integrationBranch} · 共 ${run.plan.nodes.length} 步`}
      </div>

      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0, flexWrap: 'wrap' }}>
        <FlowCanvas
          run={run}
          connected={connected}
          selectedNodeId={activeNode.id}
          onSelectNode={onSelectNode}
        />
        <StepDrawer
          run={run}
          node={activeNode}
          nodeState={activeNodeRt}
          catalog={catalog}
          transcript={transcript}
        />
      </div>
    </div>
  );
}
