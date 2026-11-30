import { useState } from 'react';
import { typeLabelZh } from '../../core/ui-rules.js';
import type { ModelCatalogEntry, NodeRuntimeState, PlanNode, RunState } from '../../core/types.js';
import {
  resolveHumanAction,
  steerNodeAction,
  swapAssignmentAction,
} from '../store.js';

type DrawerTab = 'progress' | 'changes' | 'relay' | 'troubleshoot';

export function StepDrawer(props: {
  run: RunState;
  node: PlanNode;
  nodeState: NodeRuntimeState;
  catalog: readonly ModelCatalogEntry[];
  transcript: ReadonlyArray<{ offset: number; kind: string; text: string; timestamp: string }>;
}) {
  const { run, node, nodeState, catalog, transcript } = props;
  const [tab, setTab] = useState<DrawerTab>('progress');
  const [steerInput, setSteerInput] = useState('');
  const [guidanceInput, setGuidanceInput] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const attempt = nodeState.activeAttemptId
    ? run.attempts[nodeState.activeAttemptId]
    : nodeState.attemptIds.length > 0
      ? run.attempts[nodeState.attemptIds[nodeState.attemptIds.length - 1]!]
      : undefined;

  const readyCatalog = catalog.filter((c) => c.credentialReady);

  return (
    <aside className="dsh-collab-drawer" aria-label={`步骤详情：${node.title}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
            {typeLabelZh(node)} · 第 {nodeState.attemptsUsed} 次尝试
          </div>
          <strong style={{ fontSize: 15 }}>{node.title}</strong>
        </div>
        <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
          {nodeState.assignment.agent} · {nodeState.assignment.model}
        </span>
      </div>

      <div className="dsh-collab-tabs" role="tablist">
        {(
          [
            ['progress', '进展'],
            ['changes', '改动与校验'],
            ['relay', '指令与接力'],
            ['troubleshoot', '切换与排障'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'dsh-collab-tab active' : 'dsh-collab-tab'}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'progress' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{node.brief}</div>
          {nodeState.waitingReason && (
            <div className="dsh-collab-banner-human" style={{ fontSize: 12 }}>
              <strong>当前暂停原因：</strong>
              <span>{nodeState.waitingReason}</span>
            </div>
          )}
          <div style={{ fontSize: 12, fontWeight: 600 }}>实时输出流（{transcript.length} 条）</div>
          {transcript.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>暂无执行日志输出</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 280, overflowY: 'auto' }}>
              {transcript.map((item) => (
                <div key={item.offset} style={{ fontSize: 12, borderTop: '1px solid var(--border)', paddingTop: 4 }}>
                  <code>[{item.kind}]</code> {item.text}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <input
              type="text"
              className="dsh-collab-input"
              placeholder="向当前步骤发送纠偏补充…"
              value={steerInput}
              onChange={(e) => setSteerInput(e.target.value)}
            />
            <button
              type="button"
              className="dsh-collab-btn-primary"
              disabled={!steerInput.trim()}
              onClick={async () => {
                const res = await steerNodeAction({ runId: run.runId, nodeId: node.id, text: steerInput.trim() });
                setFeedbackMsg(
                  res.ok
                    ? res.liveDelivered
                      ? '已实时送达正在执行的会话'
                      : '已加入接力队列，将在下次启动时生效'
                    : res.error ?? '发送失败',
                );
                if (res.ok) setSteerInput('');
              }}
            >
              纠偏
            </button>
          </div>
          {feedbackMsg && <div style={{ fontSize: 12, color: 'var(--accent)' }}>{feedbackMsg}</div>}
        </div>
      )}

      {tab === 'changes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
          <div><strong>写入权限：</strong>{node.permission}（范围：{node.writeScope.join(', ') || '**'}）</div>
          <div><strong>候选提交：</strong>{nodeState.candidateCommitOid ? nodeState.candidateCommitOid.slice(0, 12) : '暂无'}</div>
          <div><strong>集成分支：</strong>{run.integrationBranch}</div>
          <div><strong>验收命令（完整展示）：</strong></div>
          {node.acceptance.map((acc, idx) => (
            <div key={idx} className="dsh-collab-cmd">
              {acc.kind === 'command'
                ? `${acc.cmd} ${acc.args.join(' ')}`
                : `独立交叉审查（最多 ${acc.maxRounds} 轮，已用 ${nodeState.reviewRoundsUsed} 轮）`}
            </div>
          ))}
          {attempt?.verificationResults && attempt.verificationResults.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong>最近校验结果：</strong>
              {attempt.verificationResults.map((v, i) => (
                <div key={i} style={{ color: v.passed ? 'var(--ok)' : 'var(--fail)' }}>
                  [{v.passed ? '通过' : '失败'}] {v.summary}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'relay' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
          <div><strong>步骤任务指令：</strong></div>
          <div className="dsh-collab-cmd">{node.brief}</div>
          <div><strong>接力交接记录：</strong></div>
          {(nodeState.pendingHandoffNotes?.length ?? 0) === 0 ? (
            <div style={{ color: 'var(--text-3)' }}>尚无跨尝试接力记录</div>
          ) : (
            nodeState.pendingHandoffNotes!.map((note, idx) => (
              <div key={idx} className="dsh-collab-cmd">{note}</div>
            ))
          )}
        </div>
      )}

      {tab === 'troubleshoot' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
          <div><strong>选择理由：</strong>{nodeState.assignment.rationale}</div>
          {nodeState.swapReason && <div><strong>最近切换原因：</strong>{nodeState.swapReason}</div>}
          {attempt?.errorMessage && (
            <div style={{ color: 'var(--fail)' }}>
              <strong>最近错误：</strong>{attempt.errorKind ? `[${attempt.errorKind}] ` : ''}{attempt.errorMessage}
            </div>
          )}

          {(nodeState.status === 'planned' || nodeState.status === 'ready' || nodeState.status === 'blocked') && readyCatalog.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor="dsh-collab-swap-select"><strong>换一个执行模型（未开始前可改）：</strong></label>
              <select
                id="dsh-collab-swap-select"
                className="dsh-collab-input"
                value={`${nodeState.assignment.agent}|${nodeState.assignment.provider}|${nodeState.assignment.model}`}
                onChange={async (e) => {
                  const [agent, provider, model] = e.target.value.split('|');
                  if (!agent || !provider || !model) return;
                  const m = readyCatalog.find((c) => c.agent === agent && c.provider === provider && c.model === model);
                  const res = await swapAssignmentAction({
                    runId: run.runId,
                    nodeId: node.id,
                    expectedVersion: nodeState.version,
                    nextRoute: { agent, provider, model, effort: m?.defaultEffort ?? null },
                    reason: '用户在排障面板手动切换',
                  });
                  setFeedbackMsg(res.ok ? '已更新该步骤执行模型' : res.error ?? '切换失败');
                }}
              >
                {readyCatalog.map((c) => (
                  <option key={`${c.agent}:${c.provider}:${c.model}`} value={`${c.agent}|${c.provider}|${c.model}`}>
                    {c.displayName} ({c.agent})
                  </option>
                ))}
              </select>
            </div>
          )}

          {nodeState.status === 'waiting_human' && (
            <div className="dsh-collab-banner-human">
              <strong>人工介入处理</strong>
              <input
                type="text"
                className="dsh-collab-input"
                placeholder="输入给下一步的批示或修复建议（可选）…"
                value={guidanceInput}
                onChange={(e) => setGuidanceInput(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="dsh-collab-btn-primary"
                  onClick={async () => {
                    await resolveHumanAction({
                      runId: run.runId,
                      nodeId: node.id,
                      action: 'retry',
                      guidance: guidanceInput.trim() || undefined,
                    });
                    setGuidanceInput('');
                  }}
                >
                  继续重跑
                </button>
                <button
                  type="button"
                  className="dsh-collab-btn-ghost"
                  onClick={() => resolveHumanAction({ runId: run.runId, nodeId: node.id, action: 'skip' })}
                >
                  跳过此步
                </button>
                <button
                  type="button"
                  className="dsh-collab-btn-ghost"
                  onClick={() => resolveHumanAction({ runId: run.runId, nodeId: node.id, action: 'cancel' })}
                >
                  终止此步
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
