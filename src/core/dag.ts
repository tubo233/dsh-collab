import type { NodeRuntimeState, NodeStatus, PlanNode } from './types.js';

export interface DagBatchColumn {
  columnIndex: number;
  nodeIds: string[];
}

export function detectCycles(nodes: readonly PlanNode[]): string[] | null {
  const byId = new Map<string, PlanNode>();
  for (const node of nodes) byId.set(node.id, node);

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=visited
  const stack: string[] = [];

  function dfs(id: string): string[] | null {
    state.set(id, 1);
    stack.push(id);
    const node = byId.get(id);
    for (const dep of node?.dependsOn ?? []) {
      const s = state.get(dep) ?? 0;
      if (s === 1) {
        const idx = stack.indexOf(dep);
        return stack.slice(idx).concat(dep);
      }
      if (s === 0 && byId.has(dep)) {
        const cycle = dfs(dep);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  }

  for (const node of nodes) {
    if ((state.get(node.id) ?? 0) === 0) {
      const cycle = dfs(node.id);
      if (cycle) return cycle;
    }
  }
  return null;
}

/** Longest-path depth from any root (column 0 = no dependencies). */
export function computeLongestPathDepths(nodes: readonly PlanNode[]): Map<string, number> {
  const byId = new Map<string, PlanNode>();
  for (const node of nodes) byId.set(node.id, node);

  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  function depth(id: string): number {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) throw new Error(`Cycle detected involving node "${id}"`);
    visiting.add(id);
    const node = byId.get(id);
    let maxParent = -1;
    for (const dep of node?.dependsOn ?? []) {
      if (byId.has(dep)) {
        const d = depth(dep);
        if (d > maxParent) maxParent = d;
      }
    }
    visiting.delete(id);
    const result = maxParent + 1;
    memo.set(id, result);
    return result;
  }

  for (const node of nodes) depth(node.id);
  return memo;
}

export function layoutBatchColumns(nodes: readonly PlanNode[]): DagBatchColumn[] {
  const depths = computeLongestPathDepths(nodes);
  const cols = new Map<number, string[]>();
  for (const node of nodes) {
    const col = depths.get(node.id) ?? 0;
    const list = cols.get(col) ?? [];
    list.push(node.id);
    cols.set(col, list);
  }
  return [...cols.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([columnIndex, nodeIds]) => ({ columnIndex, nodeIds }));
}

export function computeReadyNodeIds(
  nodes: readonly PlanNode[],
  runtime: Record<string, NodeRuntimeState>,
): string[] {
  const ready: string[] = [];
  for (const node of nodes) {
    const state = runtime[node.id];
    if (!state || state.status !== 'planned') continue;
    const allDepsSucceeded = node.dependsOn.every((depId) => {
      const depState = runtime[depId];
      return depState !== undefined && (depState.status === 'succeeded' || depState.status === 'skipped');
    });
    if (allDepsSucceeded) ready.push(node.id);
  }
  return ready;
}

/** Transitive closure of downstream nodes that still have status 'planned' or 'ready'. */
export function computeDownstreamBlockedIds(
  failedNodeId: string,
  nodes: readonly PlanNode[],
  runtime: Record<string, NodeRuntimeState>,
): string[] {
  const dependents = new Map<string, string[]>();
  for (const node of nodes) {
    for (const dep of node.dependsOn) {
      const arr = dependents.get(dep) ?? [];
      arr.push(node.id);
      dependents.set(dep, arr);
    }
  }
  const result = new Set<string>();
  const queue = [...(dependents.get(failedNodeId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (result.has(id)) continue;
    const st: NodeStatus | undefined = runtime[id]?.status;
    if (st === 'planned' || st === 'ready') {
      result.add(id);
      for (const next of dependents.get(id) ?? []) queue.push(next);
    }
  }
  return [...result];
}
