import { detectCycles } from './dag.js';
import type { ModelCatalogEntry, PlanNode, PlanSpec } from './types.js';

export interface PlanValidationError {
  path: string;
  message: string;
}

export interface PlanValidationResult {
  valid: boolean;
  errors: PlanValidationError[];
  softWarnings: string[];
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((v) => canonicalize(v)).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k])).join(',') + '}';
}

/** Pure-TS SHA-256 over UTF-8 bytes so src/core keeps zero node:* imports. */
export function sha256Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15]!, 7) ^ rotr(W[t - 15]!, 18) ^ (W[t - 15]! >>> 3);
      const s1 = rotr(W[t - 2]!, 17) ^ rotr(W[t - 2]!, 19) ^ (W[t - 2]! >>> 10);
      W[t] = (W[t - 16]! + s0 + W[t - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H as unknown as [number, number, number, number, number, number, number, number];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t]! + W[t]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0]! + a) >>> 0;
    H[1] = (H[1]! + b) >>> 0;
    H[2] = (H[2]! + c) >>> 0;
    H[3] = (H[3]! + d) >>> 0;
    H[4] = (H[4]! + e) >>> 0;
    H[5] = (H[5]! + f) >>> 0;
    H[6] = (H[6]! + g) >>> 0;
    H[7] = (H[7]! + h) >>> 0;
  }
  return Array.from(H)
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

/** Contract hash frozen upon user approval (structure, briefs, permissions, acceptance, commands, protectedPaths). */
export function computePlanFreezeHash(plan: PlanSpec): string {
  const frozenPayload = {
    schemaVersion: plan.schemaVersion,
    goal: plan.goal,
    setup: plan.setup,
    allowedCommands: plan.allowedCommands,
    protectedPaths: [...plan.protectedPaths].sort(),
    finalChecks: plan.finalChecks,
    quotaPolicy: plan.quotaPolicy,
    budget: plan.budget,
    nodes: plan.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      dependsOn: [...n.dependsOn].sort(),
      taskType: n.taskType,
      brief: n.brief,
      permission: n.permission,
      writeScope: [...n.writeScope].sort(),
      acceptance: n.acceptance,
      humanGate: n.humanGate,
      assignment: n.assignment,
      fallbacks: n.fallbacks,
    })),
  };
  return sha256Hex(canonicalize(frozenPayload));
}

export function validatePlanSpec(
  plan: PlanSpec,
  catalog: readonly ModelCatalogEntry[] = [],
  previousPlan?: PlanSpec,
): PlanValidationResult {
  const errors: PlanValidationError[] = [];
  const softWarnings: string[] = [];

  if (!plan || plan.schemaVersion !== 1) {
    errors.push({ path: 'schemaVersion', message: 'schemaVersion must equal 1' });
    return { valid: false, errors, softWarnings };
  }
  if (!plan.goal || plan.goal.trim() === '') {
    errors.push({ path: 'goal', message: 'goal must be non-empty' });
  }
  if (!Array.isArray(plan.nodes) || plan.nodes.length === 0) {
    errors.push({ path: 'nodes', message: 'plan must contain at least one step' });
    return { valid: false, errors, softWarnings };
  }

  const ids = new Set<string>();
  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i]!;
    if (!node.id || node.id.trim() === '') {
      errors.push({ path: `nodes[${i}].id`, message: 'node id is required' });
    } else if (ids.has(node.id)) {
      errors.push({ path: `nodes[${i}].id`, message: `duplicate node id "${node.id}"` });
    } else {
      ids.add(node.id);
    }
    if (!node.title || node.title.trim() === '') {
      errors.push({ path: `nodes[${i}].title`, message: 'node title is required' });
    }
    if (node.kind === 'task' && (!node.brief || node.brief.trim() === '')) {
      errors.push({ path: `nodes[${i}].brief`, message: 'task node must include a brief' });
    }
    if (node.assignment.effort !== null && catalog.length > 0) {
      const match = catalog.find(
        (c) =>
          c.agent === node.assignment.agent &&
          c.provider === node.assignment.provider &&
          c.model === node.assignment.model,
      );
      if (match && !match.availableEfforts.includes(node.assignment.effort)) {
        errors.push({
          path: `nodes[${i}].assignment.effort`,
          message: `effort "${node.assignment.effort}" is not enabled for ${match.provider}/${match.model}`,
        });
      }
    }
  }

  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i]!;
    for (const dep of node.dependsOn) {
      if (!ids.has(dep)) {
        errors.push({ path: `nodes[${i}].dependsOn`, message: `unknown dependency "${dep}"` });
      }
      if (dep === node.id) {
        errors.push({ path: `nodes[${i}].dependsOn`, message: `node "${node.id}" cannot depend on itself` });
      }
    }
  }

  if (errors.length === 0) {
    const cycle = detectCycles(plan.nodes);
    if (cycle) {
      errors.push({ path: 'nodes', message: `dependency cycle detected: ${cycle.join(' -> ')}` });
    }
  }

  // Enforce pinnedByUser immutability against previous revision
  if (previousPlan) {
    const prevById = new Map<string, PlanNode>(previousPlan.nodes.map((n) => [n.id, n]));
    for (let i = 0; i < plan.nodes.length; i++) {
      const nextNode = plan.nodes[i]!;
      const prevNode = prevById.get(nextNode.id);
      if (prevNode && prevNode.assignment.pinnedByUser) {
        const same =
          prevNode.assignment.agent === nextNode.assignment.agent &&
          prevNode.assignment.provider === nextNode.assignment.provider &&
          prevNode.assignment.model === nextNode.assignment.model &&
          prevNode.assignment.effort === nextNode.assignment.effort;
        if (!same) {
          errors.push({
            path: `nodes[${i}].assignment`,
            message: `PINNED_ASSIGNMENT_CHANGED: step "${nextNode.id}" was pinned by the user and cannot be reassigned automatically`,
          });
        }
      }
    }
  }

  // Soft constraints (warn instead of rejecting, so single-agent setups still work)
  for (const node of plan.nodes) {
    if (node.kind !== 'task') continue;
    if (catalog.length > 0) {
      const primary = catalog.find(
        (c) =>
          c.agent === node.assignment.agent &&
          c.provider === node.assignment.provider &&
          c.model === node.assignment.model,
      );
      if (primary && node.fallbacks.length > 0) {
        const hasDiffQuota = node.fallbacks.some((fb) => {
          const fbEntry = catalog.find(
            (c) => c.agent === fb.agent && c.provider === fb.provider && c.model === fb.model,
          );
          return fbEntry !== undefined && fbEntry.quotaGroup !== primary.quotaGroup;
        });
        if (!hasDiffQuota) {
          softWarnings.push(
            `步骤「${node.title}」的备选方案均位于同一额度账户（${primary.quotaGroup}），主选额度用尽时备选可能同样受限。`,
          );
        }
      }
      for (const acc of node.acceptance) {
        if (acc.kind === 'review' && acc.reviewer.differentFamily) {
          const revRoute = acc.reviewer.preferredRoute;
          const revEntry = revRoute
            ? catalog.find(
                (c) => c.agent === revRoute.agent && c.provider === revRoute.provider && c.model === revRoute.model,
              )
            : undefined;
          if (primary && (!revEntry || revEntry.family === primary.family || revEntry.family === 'unknown')) {
            softWarnings.push(
              `步骤「${node.title}」要求不同模型厂商交叉评审，但当前未匹配到确认属于不同厂商家族的可用模型。`,
            );
          }
        }
      }
    }
  }

  return { valid: errors.length === 0, errors, softWarnings };
}

/** Build a normalized PlanSpec from manual step-by-step user input (all pinnedByUser=true). */
export function buildManualPlan(input: {
  goal: string;
  steps: Array<{
    id?: string;
    title: string;
    brief: string;
    dependsOn?: string[];
    taskType?: PlanNode['taskType'];
    agent: string;
    provider: string;
    model: string;
    effort: string | null;
    permission?: PlanNode['permission'];
    writeScope?: string[];
  }>;
  protectedPaths?: string[];
}): PlanSpec {
  return {
    schemaVersion: 1,
    goal: input.goal,
    assumptions: [],
    openQuestions: [],
    risks: [],
    setup: [],
    allowedCommands: [],
    protectedPaths: input.protectedPaths ?? ['package.json', 'tests/**'],
    finalChecks: [],
    quotaPolicy: { mode: 'wait-up-to', minutes: 30, stickToFallback: false },
    budget: { maxMinutes: 240, maxAttemptsPerNode: 6, maxSpend: null },
    nodes: input.steps.map((s, idx) => ({
      id: s.id ?? `step-${idx + 1}`,
      kind: 'task',
      title: s.title,
      dependsOn: s.dependsOn ?? [],
      taskType: s.taskType ?? 'implementation',
      brief: s.brief,
      assignment: {
        agent: s.agent,
        provider: s.provider,
        model: s.model,
        effort: s.effort,
        pinnedByUser: true,
        rationale: '由用户手动指定并固定执行者。',
      },
      fallbacks: [],
      permission: s.permission ?? 'workspace-write',
      writeScope: s.writeScope ?? ['**'],
      acceptance: [],
      humanGate: false,
    })),
  };
}
