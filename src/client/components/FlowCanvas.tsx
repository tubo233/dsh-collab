import { useState, type KeyboardEvent } from 'react';
import { layoutBatchColumns } from '../../core/dag.js';
import { agentInitials, nodeVisual, typeKeyOf, typeLabelZh } from '../../core/ui-rules.js';
import type { RunState } from '../../core/types.js';

export function FlowCanvas(props: {
  run: RunState;
  connected: boolean;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}) {
  const { run, connected, selectedNodeId, onSelectNode } = props;
  const [viewMode, setViewMode] = useState<'flow' | 'list'>('flow');
  const cols = layoutBatchColumns(run.plan.nodes);

  // Compute deterministic coordinates for SVG dependency edges (220px column pitch, 96px card pitch)
  const posMap = new Map<string, { col: number; row: number; x: number; y: number }>();
  for (const col of cols) {
    col.nodeIds.forEach((nid, rowIdx) => {
      posMap.set(nid, {
        col: col.columnIndex,
        row: rowIdx,
        x: col.columnIndex * 236,
        y: rowIdx * 108,
      });
    });
  }

  const totalWidth = Math.max(240, cols.length * 236);
  const maxRows = Math.max(1, ...cols.map((c) => c.nodeIds.length));
  const totalHeight = Math.max(120, maxRows * 108);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const cur = posMap.get(selectedNodeId);
    if (!cur) return;
    if (e.key === 'ArrowRight') {
      const nextCol = cols.find((c) => c.columnIndex === cur.col + 1);
      if (nextCol?.nodeIds[0]) onSelectNode(nextCol.nodeIds[Math.min(cur.row, nextCol.nodeIds.length - 1)]!);
    } else if (e.key === 'ArrowLeft') {
      const prevCol = cols.find((c) => c.columnIndex === cur.col - 1);
      if (prevCol?.nodeIds[0]) onSelectNode(prevCol.nodeIds[Math.min(cur.row, prevCol.nodeIds.length - 1)]!);
    } else if (e.key === 'ArrowDown') {
      const col = cols.find((c) => c.columnIndex === cur.col);
      if (col && cur.row + 1 < col.nodeIds.length) onSelectNode(col.nodeIds[cur.row + 1]!);
    } else if (e.key === 'ArrowUp') {
      const col = cols.find((c) => c.columnIndex === cur.col);
      if (col && cur.row - 1 >= 0) onSelectNode(col.nodeIds[cur.row - 1]!);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--text-2)' }}>按箭头键可在步骤间切换选中</span>
        <button
          type="button"
          className="dsh-collab-btn-ghost"
          style={{ padding: '3px 8px', fontSize: 12 }}
          onClick={() => setViewMode((v) => (v === 'flow' ? 'list' : 'flow'))}
        >
          {viewMode === 'flow' ? '切换列表视图' : '切换流程视图'}
        </button>
      </div>

      {viewMode === 'list' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {run.plan.nodes.map((pNode) => {
            const rt = run.nodes[pNode.id]!;
            const vis = nodeVisual(rt.status, connected);
            const tKey = typeKeyOf(pNode);
            return (
              <button
                key={pNode.id}
                type="button"
                aria-pressed={selectedNodeId === pNode.id}
                className={`dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? ' blink' : ''}`}
                onClick={() => onSelectNode(pNode.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span>
                    <strong>{pNode.title}</strong> · {typeLabelZh(pNode)}
                  </span>
                  <span>{vis.labelZh}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  {rt.assignment.agent} · {rt.assignment.model}
                  {rt.lastSummary ? ` — ${rt.lastSummary}` : ''}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          style={{ position: 'relative', overflow: 'auto', paddingBottom: 8 }}
          onKeyDown={handleKeyDown}
        >
          <svg
            aria-hidden="true"
            width={totalWidth}
            height={totalHeight}
            style={{ position: 'absolute', top: 24, left: 0, pointerEvents: 'none' }}
          >
            {run.plan.nodes.flatMap((n) => {
              const targetPos = posMap.get(n.id);
              if (!targetPos) return [];
              const targetRt = run.nodes[n.id];
              const isHighlighted = targetRt?.status === 'active' || selectedNodeId === n.id;
              return n.dependsOn.map((depId) => {
                const srcPos = posMap.get(depId);
                if (!srcPos) return null;
                const x1 = srcPos.x + 206;
                const y1 = srcPos.y + 42;
                const x2 = targetPos.x;
                const y2 = targetPos.y + 42;
                const mx = (x1 + x2) / 2;
                return (
                  <path
                    key={`${depId}->${n.id}`}
                    d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                    className={isHighlighted ? 'dsh-collab-edge active' : 'dsh-collab-edge'}
                  />
                );
              });
            })}
          </svg>

          <div style={{ display: 'flex', gap: 30, alignItems: 'flex-start', position: 'relative' }}>
            {cols.map((col) => (
              <div key={col.columnIndex} style={{ width: 206, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--text-2)', height: 18 }}>
                  第 {col.columnIndex + 1} 批{col.nodeIds.length > 1 ? ` · ${col.nodeIds.length} 步同时跑` : ''}
                </div>
                {col.nodeIds.map((nid) => {
                  const pNode = run.plan.nodes.find((n) => n.id === nid)!;
                  const rt = run.nodes[nid]!;
                  const tKey = typeKeyOf(pNode);
                  const vis = nodeVisual(rt.status, connected);
                  const isSel = selectedNodeId === nid;
                  return (
                    <button
                      key={nid}
                      type="button"
                      aria-pressed={isSel}
                      className={`dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? ' blink' : ''}`}
                      style={{
                        minHeight: 88,
                        outline: isSel ? '2px solid var(--accent)' : undefined,
                      }}
                      onClick={() => onSelectNode(nid)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-2)' }}>
                        <span>{typeLabelZh(pNode)}</span>
                        <span>{vis.labelZh}</span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>{pNode.title}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginTop: 6 }}>
                        <span className="dsh-collab-badge">{agentInitials(rt.assignment.agent)}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {rt.assignment.agent} · {rt.assignment.model}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
