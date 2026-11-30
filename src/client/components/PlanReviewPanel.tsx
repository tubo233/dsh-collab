import { useState } from 'react';
import { layoutBatchColumns } from '../../core/dag.js';
import { computePlanFreezeHash } from '../../core/schema.js';
import { agentInitials, typeKeyOf, typeLabelZh } from '../../core/ui-rules.js';
import type { ModelCatalogEntry, RunState } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';
import { approveRunAction, swapAssignmentAction } from '../store.js';

export function PlanReviewPanel(props: {
  t: DshLocaleTranslator;
  run: RunState;
  catalog: readonly ModelCatalogEntry[];
}) {
  const { run, catalog } = props;
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cols = layoutBatchColumns(run.plan.nodes);
  const readyCatalog = catalog.filter((c) => c.credentialReady);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="dsh-collab-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{props.t('stage.review')} · 方案版本 v{run.revision}</div>
            <strong style={{ fontSize: 15 }}>{run.plan.goal}</strong>
          </div>
          {!run.approvedByUser && (
            <button
              type="button"
              className="dsh-collab-btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg(null);
                const res = await approveRunAction({
                  runId: run.runId,
                  planHash: run.planHash ?? computePlanFreezeHash(run.plan),
                  expectedRevision: run.revision,
                });
                if (!res.ok) setErrorMsg(res.error ?? '批准失败');
                setBusy(false);
              }}
            >
              {busy ? '正在启动…' : props.t('card.approveBtn')}
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--text-2)', flexWrap: 'wrap' }}>
          <span>额度策略：{run.plan.quotaPolicy.mode}（上限 {run.plan.quotaPolicy.minutes} 分钟）</span>
          <span>每步最多尝试：{run.plan.budget.maxAttemptsPerNode} 次</span>
          <span>花费上限：{run.plan.budget.maxSpend === null ? '未设定（禁自动切按量计费）' : `$${run.plan.budget.maxSpend}`}</span>
        </div>

        {run.softConstraintWarnings.length > 0 && (
          <div style={{ fontSize: 12, color: 'var(--human)' }}>
            提示：{run.softConstraintWarnings.join('；')}
          </div>
        )}
        {errorMsg && <div style={{ fontSize: 12, color: 'var(--fail)' }}>{errorMsg}</div>}
      </div>

      {run.plan.setup.length > 0 && (
        <div className="dsh-collab-card">
          <strong>准备与环境命令（默认展开供审查）</strong>
          {run.plan.setup.map((c, idx) => (
            <div key={idx} className="dsh-collab-cmd">
              {c.cmd} {c.args.join(' ')}
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {cols.map((col) => (
          <div key={col.columnIndex} className="dsh-collab-card">
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
              第 {col.columnIndex + 1} 批{col.nodeIds.length > 1 ? ` · ${col.nodeIds.length} 步并行` : ''}
            </div>
            {col.nodeIds.map((nid) => {
              const pNode = run.plan.nodes.find((n) => n.id === nid)!;
              const rt = run.nodes[nid]!;
              const tKey = typeKeyOf(pNode);
              const scoreLabel = rt.assignment.why?.trim() ? rt.assignment.why : '暂无榜单数据';

              return (
                <div
                  key={nid}
                  className={`dsh-collab-node ty-${tKey}`}
                  style={{ cursor: 'default', marginTop: 4 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      [{typeLabelZh(pNode)}] {pNode.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      <span className="dsh-collab-badge">{agentInitials(rt.assignment.agent)}</span>
                      <span>{rt.assignment.agent} · {rt.assignment.model}</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>
                    <strong>为什么选它：</strong>{rt.assignment.rationale} · {scoreLabel}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    <strong>改动范围：</strong>{pNode.writeScope.join(', ') || '**'}（{pNode.permission}）
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>验收检查命令（完整展示）：</div>
                    {pNode.acceptance.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--text-3)' }}>无额外命令验收</div>
                    ) : (
                      pNode.acceptance.map((acc, aIdx) => (
                        <div key={aIdx} className="dsh-collab-cmd" style={{ marginTop: 4 }}>
                          {acc.kind === 'command'
                            ? `${acc.cmd} ${acc.args.join(' ')}`
                            : `独立交叉审查（最多 ${acc.maxRounds} 轮）`}
                        </div>
                      ))
                    )}
                  </div>
                  {readyCatalog.length > 0 && !rt.assignment.pinnedByUser && (
                    <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-2)' }}>换一个：</span>
                      <select
                        className="dsh-collab-input"
                        style={{ width: 'auto', fontSize: 12 }}
                        value={`${rt.assignment.agent}|${rt.assignment.provider}|${rt.assignment.model}`}
                        onChange={async (e) => {
                          const [agent, provider, model] = e.target.value.split('|');
                          if (!agent || !provider || !model) return;
                          const matched = readyCatalog.find((c) => c.agent === agent && c.provider === provider && c.model === model);
                          await swapAssignmentAction({
                            runId: run.runId,
                            nodeId: nid,
                            expectedVersion: rt.version,
                            nextRoute: {
                              agent,
                              provider,
                              model,
                              effort: matched?.defaultEffort ?? null,
                            },
                            reason: '用户在方案审阅页手动切换',
                          });
                        }}
                      >
                        {!readyCatalog.some(
                          (c) => c.agent === rt.assignment.agent && c.provider === rt.assignment.provider && c.model === rt.assignment.model,
                        ) && (
                          <option value={`${rt.assignment.agent}|${rt.assignment.provider}|${rt.assignment.model}`}>
                            {rt.assignment.agent} · {rt.assignment.model}
                          </option>
                        )}
                        {readyCatalog.map((c) => (
                          <option key={`${c.agent}:${c.provider}:${c.model}`} value={`${c.agent}|${c.provider}|${c.model}`}>
                            {c.displayName} ({c.agent})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
