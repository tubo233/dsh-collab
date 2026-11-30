// src/server/index.ts
import z from "@deepseek-ai/schemastery";

// src/runtime/collab-service.ts
import { randomUUID } from "node:crypto";
import { join as join3 } from "node:path";

// src/core/dag.ts
function detectCycles(nodes) {
  const byId = /* @__PURE__ */ new Map();
  for (const node of nodes) byId.set(node.id, node);
  const state = /* @__PURE__ */ new Map();
  const stack = [];
  function dfs(id) {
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
function computeReadyNodeIds(nodes, runtime) {
  const ready = [];
  for (const node of nodes) {
    const state = runtime[node.id];
    if (!state || state.status !== "planned") continue;
    const allDepsSucceeded = node.dependsOn.every((depId) => {
      const depState = runtime[depId];
      return depState !== void 0 && (depState.status === "succeeded" || depState.status === "skipped");
    });
    if (allDepsSucceeded) ready.push(node.id);
  }
  return ready;
}
function computeDownstreamBlockedIds(failedNodeId, nodes, runtime) {
  const dependents = /* @__PURE__ */ new Map();
  for (const node of nodes) {
    for (const dep of node.dependsOn) {
      const arr = dependents.get(dep) ?? [];
      arr.push(node.id);
      dependents.set(dep, arr);
    }
  }
  const result = /* @__PURE__ */ new Set();
  const queue = [...dependents.get(failedNodeId) ?? []];
  while (queue.length > 0) {
    const id = queue.shift();
    if (result.has(id)) continue;
    const st = runtime[id]?.status;
    if (st === "planned" || st === "ready") {
      result.add(id);
      for (const next of dependents.get(id) ?? []) queue.push(next);
    }
  }
  return [...result];
}

// src/core/routing.ts
var DEFAULT_ROUTING_POLICY = {
  planning: { intelligence: 0.6, coding: 0.15, longContext: 0.15, lowHallucination: 0.1, speed: 0, costEfficiency: 0 },
  implementation: { intelligence: 0.25, coding: 0.55, longContext: 0.05, lowHallucination: 0.05, speed: 0.05, costEfficiency: 0.05 },
  frontend: { intelligence: 0.2, coding: 0.55, longContext: 0.05, lowHallucination: 0.05, speed: 0.1, costEfficiency: 0.05 },
  debugging: { intelligence: 0.3, coding: 0.55, longContext: 0.05, lowHallucination: 0.1, speed: 0, costEfficiency: 0 },
  refactor: { intelligence: 0.25, coding: 0.5, longContext: 0.15, lowHallucination: 0.05, speed: 0, costEfficiency: 0.05 },
  testing: { intelligence: 0.2, coding: 0.5, longContext: 0.05, lowHallucination: 0.15, speed: 0.05, costEfficiency: 0.05 },
  review: { intelligence: 0.4, coding: 0.25, longContext: 0.1, lowHallucination: 0.25, speed: 0, costEfficiency: 0 },
  docs: { intelligence: 0.35, coding: 0.05, longContext: 0.35, lowHallucination: 0.2, speed: 0.05, costEfficiency: 0 },
  research: { intelligence: 0.4, coding: 0.05, longContext: 0.3, lowHallucination: 0.25, speed: 0, costEfficiency: 0 },
  mechanical: { intelligence: 0.1, coding: 0.15, longContext: 0.05, lowHallucination: 0.1, speed: 0.3, costEfficiency: 0.3 }
};
function normalizeModelAlias(modelId) {
  const colonIdx = modelId.indexOf(":");
  const bare = colonIdx > 0 && colonIdx < 10 ? modelId.slice(colonIdx + 1) : modelId;
  return bare.toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function matchLeaderboardEntry(modelId, leaderboards, aliases = {}) {
  const explicit = aliases[modelId];
  if (explicit) {
    const exact = leaderboards.find((l) => l.canonicalName.toLowerCase() === explicit.toLowerCase());
    if (exact) return exact;
  }
  const target = normalizeModelAlias(modelId);
  if (target === "") return void 0;
  return leaderboards.find((l) => normalizeModelAlias(l.canonicalName) === target);
}
function rankCandidatesForTask(taskType, catalog, leaderboards, battleRecords, aliases = {}, policy = DEFAULT_ROUTING_POLICY) {
  const weights = policy[taskType];
  const ready = catalog.filter((c) => c.credentialReady);
  const scored = ready.map((entry) => {
    const lb = matchLeaderboardEntry(entry.model, leaderboards, aliases);
    const battle = battleRecords.find(
      (r) => r.agent === entry.agent && r.provider === entry.provider && r.model === entry.model && r.taskType === taskType
    );
    const route = {
      agent: entry.agent,
      provider: entry.provider,
      model: entry.model,
      effort: entry.defaultEffort
    };
    if (!lb) {
      const reasons2 = ["\u6682\u65E0\u699C\u5355\u6570\u636E\uFF08\u6309\u4FDD\u5B88\u987A\u5E8F\u6392\u5728\u6709\u699C\u5355\u6A21\u578B\u4E4B\u540E\uFF09"];
      if (battle && battle.runs > 0) {
        reasons2.push(`\u672C\u673A\u6218\u7EE9\uFF1A${battle.successes}/${battle.runs} \u6B21\u901A\u8FC7`);
      }
      return {
        entry,
        route,
        score: null,
        scoreSource: "\u6682\u65E0\u699C\u5355\u6570\u636E",
        reasons: reasons2,
        battleRecord: battle
      };
    }
    const intel = lb.intelligenceIndex ?? 0;
    const coding = lb.codingIndex ?? lb.sweBench ?? lb.terminalBench ?? intel;
    const lcr = lb.lcrIndex ?? intel;
    const lowHallu = lb.hallucinationIndex !== void 0 ? Math.max(0, 100 - lb.hallucinationIndex) : intel;
    const speed = lb.medianTimeSec && lb.medianTimeSec > 0 ? Math.min(100, 300 / lb.medianTimeSec) : 50;
    const costEff = lb.costPerTaskUsd && lb.costPerTaskUsd > 0 ? Math.min(100, 10 / lb.costPerTaskUsd) : 50;
    const rawScore = intel * weights.intelligence + coding * weights.coding + lcr * weights.longContext + lowHallu * weights.lowHallucination + speed * weights.speed + costEff * weights.costEfficiency;
    const score = Math.round(rawScore * 10) / 10;
    const reasons = [
      `\u7EFC\u5408\u5206 ${score}\uFF08\u6765\u6E90\uFF1A${lb.source}\uFF0C${lb.fetchedAt.slice(0, 10)}\uFF09`
    ];
    if (lb.codingIndex !== void 0) reasons.push(`\u7F16\u7801\u6307\u6570 ${lb.codingIndex}`);
    if (lb.intelligenceIndex !== void 0) reasons.push(`\u667A\u529B\u6307\u6570 ${lb.intelligenceIndex}`);
    if (battle && battle.runs > 0) {
      reasons.push(`\u672C\u673A\u540C\u7C7B\u6218\u7EE9\uFF1A${battle.successes}/${battle.runs} \u6B21\u901A\u8FC7`);
    }
    return {
      entry,
      route,
      score,
      scoreSource: `${lb.source} (${lb.fetchedAt.slice(0, 10)})`,
      reasons,
      leaderboard: lb,
      battleRecord: battle
    };
  });
  return scored.sort((a, b) => {
    if (a.score !== null && b.score === null) return -1;
    if (a.score === null && b.score !== null) return 1;
    if (a.score !== null && b.score !== null && a.score !== b.score) return b.score - a.score;
    const aSucc = a.battleRecord?.successes ?? 0;
    const bSucc = b.battleRecord?.successes ?? 0;
    if (aSucc !== bSucc) return bSucc - aSucc;
    return a.entry.displayName.localeCompare(b.entry.displayName);
  });
}

// src/core/schema.ts
function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map((v) => canonicalize(v)).join(",") + "]";
  const obj = value;
  const keys = Object.keys(obj).filter((k) => obj[k] !== void 0).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(obj[k])).join(",") + "}";
}
function sha256Hex(input) {
  const utf8 = new TextEncoder().encode(input);
  const K = new Uint32Array([
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ]);
  const H = new Uint32Array([
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ]);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 128;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 4294967296), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  const W = new Uint32Array(64);
  const rotr = (x, n) => x >>> n | x << 32 - n;
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ W[t - 15] >>> 3;
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ W[t - 2] >>> 10;
      W[t] = W[t - 16] + s0 + W[t - 7] + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const temp1 = h + S1 + ch + K[t] + W[t] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const temp2 = S0 + maj >>> 0;
      h = g;
      g = f;
      f = e;
      e = d + temp1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2 >>> 0;
    }
    H[0] = H[0] + a >>> 0;
    H[1] = H[1] + b >>> 0;
    H[2] = H[2] + c >>> 0;
    H[3] = H[3] + d >>> 0;
    H[4] = H[4] + e >>> 0;
    H[5] = H[5] + f >>> 0;
    H[6] = H[6] + g >>> 0;
    H[7] = H[7] + h >>> 0;
  }
  return Array.from(H).map((x) => x.toString(16).padStart(8, "0")).join("");
}
function computePlanFreezeHash(plan) {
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
      fallbacks: n.fallbacks
    }))
  };
  return sha256Hex(canonicalize(frozenPayload));
}
function validatePlanSpec(plan, catalog = [], previousPlan) {
  const errors = [];
  const softWarnings = [];
  if (!plan || plan.schemaVersion !== 1) {
    errors.push({ path: "schemaVersion", message: "schemaVersion must equal 1" });
    return { valid: false, errors, softWarnings };
  }
  if (!plan.goal || plan.goal.trim() === "") {
    errors.push({ path: "goal", message: "goal must be non-empty" });
  }
  if (!Array.isArray(plan.nodes) || plan.nodes.length === 0) {
    errors.push({ path: "nodes", message: "plan must contain at least one step" });
    return { valid: false, errors, softWarnings };
  }
  const ids = /* @__PURE__ */ new Set();
  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i];
    if (!node.id || node.id.trim() === "") {
      errors.push({ path: `nodes[${i}].id`, message: "node id is required" });
    } else if (ids.has(node.id)) {
      errors.push({ path: `nodes[${i}].id`, message: `duplicate node id "${node.id}"` });
    } else {
      ids.add(node.id);
    }
    if (!node.title || node.title.trim() === "") {
      errors.push({ path: `nodes[${i}].title`, message: "node title is required" });
    }
    if (node.kind === "task" && (!node.brief || node.brief.trim() === "")) {
      errors.push({ path: `nodes[${i}].brief`, message: "task node must include a brief" });
    }
    if (node.assignment.effort !== null && catalog.length > 0) {
      const match = catalog.find(
        (c) => c.agent === node.assignment.agent && c.provider === node.assignment.provider && c.model === node.assignment.model
      );
      if (match && !match.availableEfforts.includes(node.assignment.effort)) {
        errors.push({
          path: `nodes[${i}].assignment.effort`,
          message: `effort "${node.assignment.effort}" is not enabled for ${match.provider}/${match.model}`
        });
      }
    }
  }
  for (let i = 0; i < plan.nodes.length; i++) {
    const node = plan.nodes[i];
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
      errors.push({ path: "nodes", message: `dependency cycle detected: ${cycle.join(" -> ")}` });
    }
  }
  if (previousPlan) {
    const prevById = new Map(previousPlan.nodes.map((n) => [n.id, n]));
    for (let i = 0; i < plan.nodes.length; i++) {
      const nextNode = plan.nodes[i];
      const prevNode = prevById.get(nextNode.id);
      if (prevNode && prevNode.assignment.pinnedByUser) {
        const same = prevNode.assignment.agent === nextNode.assignment.agent && prevNode.assignment.provider === nextNode.assignment.provider && prevNode.assignment.model === nextNode.assignment.model && prevNode.assignment.effort === nextNode.assignment.effort;
        if (!same) {
          errors.push({
            path: `nodes[${i}].assignment`,
            message: `PINNED_ASSIGNMENT_CHANGED: step "${nextNode.id}" was pinned by the user and cannot be reassigned automatically`
          });
        }
      }
    }
  }
  for (const node of plan.nodes) {
    if (node.kind !== "task") continue;
    if (catalog.length > 0) {
      const primary = catalog.find(
        (c) => c.agent === node.assignment.agent && c.provider === node.assignment.provider && c.model === node.assignment.model
      );
      if (primary && node.fallbacks.length > 0) {
        const hasDiffQuota = node.fallbacks.some((fb) => {
          const fbEntry = catalog.find(
            (c) => c.agent === fb.agent && c.provider === fb.provider && c.model === fb.model
          );
          return fbEntry !== void 0 && fbEntry.quotaGroup !== primary.quotaGroup;
        });
        if (!hasDiffQuota) {
          softWarnings.push(
            `\u6B65\u9AA4\u300C${node.title}\u300D\u7684\u5907\u9009\u65B9\u6848\u5747\u4F4D\u4E8E\u540C\u4E00\u989D\u5EA6\u8D26\u6237\uFF08${primary.quotaGroup}\uFF09\uFF0C\u4E3B\u9009\u989D\u5EA6\u7528\u5C3D\u65F6\u5907\u9009\u53EF\u80FD\u540C\u6837\u53D7\u9650\u3002`
          );
        }
      }
      for (const acc of node.acceptance) {
        if (acc.kind === "review" && acc.reviewer.differentFamily) {
          const revRoute = acc.reviewer.preferredRoute;
          const revEntry = revRoute ? catalog.find(
            (c) => c.agent === revRoute.agent && c.provider === revRoute.provider && c.model === revRoute.model
          ) : void 0;
          if (primary && (!revEntry || revEntry.family === primary.family || revEntry.family === "unknown")) {
            softWarnings.push(
              `\u6B65\u9AA4\u300C${node.title}\u300D\u8981\u6C42\u4E0D\u540C\u6A21\u578B\u5382\u5546\u4EA4\u53C9\u8BC4\u5BA1\uFF0C\u4F46\u5F53\u524D\u672A\u5339\u914D\u5230\u786E\u8BA4\u5C5E\u4E8E\u4E0D\u540C\u5382\u5546\u5BB6\u65CF\u7684\u53EF\u7528\u6A21\u578B\u3002`
            );
          }
        }
      }
    }
  }
  return { valid: errors.length === 0, errors, softWarnings };
}

// src/core/state-machine.ts
var NODE_TRANSITIONS = {
  planned: ["ready", "blocked", "skipped", "cancelled"],
  ready: ["active", "waiting_quota", "cancelled"],
  active: ["verifying", "waiting_quota", "waiting_human", "failed", "cancelled"],
  waiting_quota: ["ready", "active", "waiting_human", "cancelled"],
  verifying: ["merging", "active", "waiting_human", "failed", "cancelled"],
  merging: ["succeeded", "waiting_human", "failed", "cancelled"],
  waiting_human: ["planned", "ready", "active", "verifying", "merging", "succeeded", "failed", "skipped", "cancelled"],
  blocked: ["planned", "skipped", "cancelled"],
  succeeded: [],
  failed: [],
  cancelled: [],
  skipped: []
};
var TERMINAL_NODE_STATUSES = /* @__PURE__ */ new Set([
  "succeeded",
  "failed",
  "cancelled",
  "skipped"
]);
function canTransitionNode(from, to) {
  return NODE_TRANSITIONS[from].includes(to);
}
function transitionNodeStatus(node, to) {
  if (!canTransitionNode(node.status, to)) {
    throw new Error(`INVALID_NODE_TRANSITION: ${node.nodeId} cannot move ${node.status} -> ${to}`);
  }
  return {
    ...node,
    status: to,
    version: node.version + 1
  };
}
function swapUnstartedAssignment(node, expectedVersion, nextRoute, reason = "\u7528\u6237\u624B\u52A8\u66F4\u6362\u6267\u884C\u8005") {
  if (node.version !== expectedVersion) {
    throw new Error(`VERSION_CONFLICT: \u8282\u70B9 ${node.nodeId} \u72B6\u6001\u5DF2\u53D8\uFF08\u5F53\u524D\u7248\u672C ${node.version}\uFF0C\u9884\u671F ${expectedVersion}\uFF09`);
  }
  if (node.status !== "planned" && node.status !== "ready" && node.status !== "blocked") {
    throw new Error(`INVALID_STATE: \u8282\u70B9 ${node.nodeId} \u5904\u4E8E ${node.status}\uFF0C\u5DF2\u5F00\u59CB\u540E\u4E0D\u53EF\u66F4\u6362\u6267\u884C\u8005`);
  }
  const prevRoute = {
    agent: node.assignment.agent,
    provider: node.assignment.provider,
    model: node.assignment.model,
    effort: node.assignment.effort
  };
  const filteredFallbacks = node.fallbacks.filter(
    (f) => !(f.agent === prevRoute.agent && f.provider === prevRoute.provider && f.model === prevRoute.model && f.effort === prevRoute.effort)
  );
  const nextAssignment = {
    ...nextRoute,
    pinnedByUser: true,
    rationale: reason
  };
  return {
    ...node,
    version: node.version + 1,
    assignment: nextAssignment,
    fallbacks: [{ ...prevRoute, why: "\u88AB\u66FF\u6362\u524D\u7684\u539F\u5B9A\u6267\u884C\u8005" }, ...filteredFallbacks],
    swappedFromInitial: true,
    swapReason: reason
  };
}
function lockNodeForAttempt(node, expectedVersion, attemptId) {
  if (node.version !== expectedVersion) {
    throw new Error(`VERSION_CONFLICT: \u8282\u70B9 ${node.nodeId} \u5DF2\u88AB\u5E76\u53D1\u4FEE\u6539`);
  }
  if (node.status !== "ready") {
    throw new Error(`INVALID_STATE: \u8282\u70B9 ${node.nodeId} \u5F53\u524D\u4E3A ${node.status}\uFF0C\u65E0\u6CD5\u542F\u52A8`);
  }
  if (node.activeAttemptId !== void 0) {
    throw new Error(`ACTIVE_ATTEMPT_EXISTS: \u8282\u70B9 ${node.nodeId} \u5DF2\u6709\u6D3B\u52A8\u5C1D\u8BD5 ${node.activeAttemptId}`);
  }
  return {
    ...node,
    status: "active",
    version: node.version + 1,
    activeAttemptId: attemptId,
    attemptIds: [...node.attemptIds, attemptId],
    attemptsUsed: node.attemptsUsed + 1
  };
}

// src/drivers/fake.ts
var FakeWorkerDriver = class {
  id = "fake";
  supportsSteer = true;
  startCalls = [];
  behaviors = /* @__PURE__ */ new Map();
  defaultBehavior = {
    delayMs: 10,
    events: [
      { kind: "thinking_delta", text: "\u6B63\u5728\u5206\u6790\u4EFB\u52A1\u4E66\u5E76\u51C6\u5907\u4FEE\u6539\u65B9\u6848" },
      { kind: "tool_call", toolName: "edit_file", argsSummary: "update target" },
      { kind: "usage", inputTokens: 1200, cachedInputTokens: 600, outputTokens: 320 },
      { kind: "turn_end", exitCode: 0, summary: "\u5DF2\u5B8C\u6210\u4EFB\u52A1\u8981\u6C42" }
    ],
    exitCode: 0
  };
  enqueueBehavior(nodeId, behavior) {
    const arr = this.behaviors.get(nodeId) ?? [];
    arr.push(behavior);
    this.behaviors.set(nodeId, arr);
  }
  async start(spec, signal) {
    this.startCalls.push(spec);
    const queue = this.behaviors.get(spec.nodeId);
    const behavior = queue && queue.length > 0 ? queue.shift() : this.defaultBehavior;
    let aborted = false;
    const steeredMessages = [];
    const events = {
      async *[Symbol.asyncIterator]() {
        const delay = behavior.delayMs ?? 10;
        if (delay > 0) {
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, delay);
            signal.addEventListener("abort", () => {
              clearTimeout(timer);
              aborted = true;
              resolve();
            }, { once: true });
          });
        }
        if (aborted) {
          yield { kind: "error", errorKind: "crash", message: "aborted" };
          return;
        }
        if (behavior.writeHandoff) {
          await behavior.writeHandoff(spec);
        }
        if (behavior.failWith) {
          yield { kind: "error", errorKind: behavior.failWith.errorKind, message: behavior.failWith.message };
          return;
        }
        for (const ev of behavior.events ?? []) {
          yield ev;
        }
        if (steeredMessages.length > 0) {
          yield { kind: "message_delta", text: `\u6536\u5230\u8865\u5145\u8981\u6C42\uFF1A${steeredMessages.join("; ")}` };
        }
        if (!behavior.events?.some((e) => e.kind === "turn_end")) {
          yield { kind: "turn_end", exitCode: behavior.exitCode ?? 0, summary: "Fake completed" };
        }
      }
    };
    return {
      sessionId: `fake-sess-${spec.attemptId}`,
      events,
      async steer(text) {
        steeredMessages.push(text);
        return { delivered: true, mode: "steered" };
      },
      async interrupt() {
        aborted = true;
      },
      async dispose() {
        aborted = true;
      }
    };
  }
};

// src/runtime/event-store.ts
import { appendFile, mkdir, open, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";

// src/core/handoff.ts
function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  if (typeof btoa === "function") return btoa(bin);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = a << 16 | (b ?? 0) << 8 | (c ?? 0);
    out += chars[n >> 18 & 63] + chars[n >> 12 & 63];
    out += b !== void 0 ? chars[n >> 6 & 63] : "=";
    out += c !== void 0 ? chars[n & 63] : "=";
  }
  return out;
}
function toHex(str) {
  const bytes = new TextEncoder().encode(str);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function redactSecrets(text, secrets) {
  let out = text;
  for (const secret of secrets) {
    if (!secret || secret.length < 6) continue;
    const variants = [
      secret,
      toBase64(secret),
      encodeURIComponent(secret),
      toHex(secret)
    ];
    for (const v of variants) {
      if (v.length >= 6 && out.includes(v)) {
        out = out.split(v).join("[REDACTED]");
      }
    }
  }
  return out;
}

// src/runtime/event-store.ts
async function atomicWriteFile(filePath, content) {
  await mkdir(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const fh = await open(tmpPath, "w");
  try {
    await fh.writeFile(content, "utf8");
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmpPath, filePath);
}
function applyDomainEvent(state, ev) {
  if (ev.type === "run.created") {
    const initial = ev.payload.initialState;
    return { ...initial, lastSeq: ev.seq, epoch: ev.epoch, updatedAt: ev.timestamp };
  }
  if (!state) {
    throw new Error(`Cannot apply event "${ev.type}" seq=${ev.seq} without run.created`);
  }
  const next = {
    ...state,
    lastSeq: ev.seq,
    epoch: ev.epoch,
    updatedAt: ev.timestamp
  };
  switch (ev.type) {
    case "run.plan_revised": {
      const plan = ev.payload.plan;
      const nodes = { ...next.nodes };
      for (const n of plan.nodes) {
        if (!nodes[n.id]) {
          nodes[n.id] = {
            nodeId: n.id,
            version: 1,
            status: "planned",
            assignment: n.assignment,
            fallbacks: n.fallbacks,
            swappedFromInitial: false,
            attemptIds: [],
            attemptsUsed: 0,
            hostFeedbackRetriesUsed: 0,
            reviewRoundsUsed: 0,
            askHostCount: 0
          };
        } else {
          nodes[n.id] = {
            ...nodes[n.id],
            assignment: n.assignment,
            fallbacks: n.fallbacks
          };
        }
      }
      return { ...next, plan, nodes, revision: next.revision + 1 };
    }
    case "run.approved": {
      return {
        ...next,
        approvedByUser: true,
        approvedAt: ev.timestamp,
        planHash: ev.payload.planHash,
        status: "running"
      };
    }
    case "run.status_changed": {
      return { ...next, status: ev.payload.status };
    }
    case "run.paused": {
      return { ...next, paused: true, status: "paused" };
    }
    case "run.resumed": {
      return { ...next, paused: false, status: "running" };
    }
    case "node.status_changed": {
      const nodeId = ev.payload.nodeId;
      const patch = ev.payload.nodeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case "node.assignment_swapped": {
      const nodeId = ev.payload.nodeId;
      const patch = ev.payload.nodeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case "node.locked_for_attempt": {
      const nodeId = ev.payload.nodeId;
      const patch = ev.payload.nodeState;
      return { ...next, nodes: { ...next.nodes, [nodeId]: patch } };
    }
    case "attempt.started":
    case "attempt.updated":
    case "attempt.ended": {
      const attempt = ev.payload.attempt;
      const spendDelta = typeof ev.payload.spendDeltaUsd === "number" ? ev.payload.spendDeltaUsd : 0;
      return {
        ...next,
        attempts: { ...next.attempts, [attempt.id]: attempt },
        totalEstimatedSpendUsd: next.totalEstimatedSpendUsd + spendDelta
      };
    }
    case "git.published": {
      return {
        ...next,
        integrationTipOid: ev.payload.candidateOid
      };
    }
    case "attempt.intent_spawn":
    case "git.intent_publish":
    case "notice.queued":
    case "notice.delivered":
      return next;
  }
}
var RunEventStore = class {
  runDir;
  eventsPath;
  statePath;
  transcriptsDir;
  writeQueue = Promise.resolve();
  transcriptQueues = /* @__PURE__ */ new Map();
  transcriptOffsets = /* @__PURE__ */ new Map();
  lastSeq = 0;
  cachedState = null;
  secrets = [];
  constructor(runDir) {
    this.runDir = runDir;
    this.eventsPath = join(runDir, "events.jsonl");
    this.statePath = join(runDir, "state.json");
    this.transcriptsDir = join(runDir, "transcripts");
  }
  setSecrets(secrets) {
    this.secrets = secrets;
  }
  getState() {
    return this.cachedState;
  }
  /** Serialized single-writer append + atomic checkpoint. */
  async append(type, payload, opts) {
    let emitted;
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(this.runDir, { recursive: true });
      const seq = this.lastSeq + 1;
      const rawJson = JSON.stringify({
        seq,
        schemaVersion: 1,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        epoch: opts.epoch,
        runId: opts.runId,
        ...opts.attemptId ? { attemptId: opts.attemptId } : {},
        ...opts.operationId ? { operationId: opts.operationId } : {},
        type,
        payload
      });
      const safeLine = redactSecrets(rawJson, this.secrets);
      const event = JSON.parse(safeLine);
      await appendFile(this.eventsPath, safeLine + "\n", "utf8");
      this.lastSeq = seq;
      this.cachedState = applyDomainEvent(this.cachedState, event);
      await atomicWriteFile(this.statePath, JSON.stringify(this.cachedState, null, 2));
      emitted = event;
    });
    await this.writeQueue;
    return emitted;
  }
  async appendTranscript(attemptId, item, maxBytes = 8 * 1024 * 1024) {
    let result;
    const prev = this.transcriptQueues.get(attemptId) ?? Promise.resolve();
    const next = prev.then(async () => {
      await mkdir(this.transcriptsDir, { recursive: true });
      const file = join(this.transcriptsDir, `${attemptId}.jsonl`);
      let offset = this.transcriptOffsets.get(attemptId);
      const existing = offset === void 0 ? await readFile(file, "utf8").catch(() => "") : "";
      if (offset === void 0) {
        offset = existing === "" ? 0 : existing.split("\n").filter((l) => l.length > 0).length;
      }
      const statSize = existing !== "" ? Buffer.byteLength(existing, "utf8") : 0;
      if (statSize >= maxBytes) {
        result = { ...item, attemptId, offset };
        return;
      }
      const record = {
        ...item,
        attemptId,
        offset,
        text: redactSecrets(item.text, this.secrets)
      };
      await appendFile(file, JSON.stringify(record) + "\n", "utf8");
      this.transcriptOffsets.set(attemptId, offset + 1);
      result = record;
    });
    this.transcriptQueues.set(attemptId, next.catch(() => {
    }));
    await next;
    return result;
  }
  async readTranscript(attemptId, sinceOffset = 0) {
    const file = join(this.transcriptsDir, `${attemptId}.jsonl`);
    const raw = await readFile(file, "utf8").catch(() => "");
    if (!raw) return [];
    const items = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed.offset >= sinceOffset) items.push(parsed);
      } catch {
      }
    }
    return items;
  }
  /**
   * Replays all events from `events.jsonl` and compares against checkpoint `state.json`.
   * Only truncates an incomplete trailing line; mid-file corruption or sequence gaps throw explicitly.
   */
  async loadOrReplay(fromScratch = false) {
    const rawEvents = await readFile(this.eventsPath, "utf8").catch(() => "");
    const rawLines = rawEvents === "" ? [] : rawEvents.split("\n");
    const events = [];
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (line.trim() === "") continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed.seq !== events.length + 1) {
          throw new Error(`Event sequence gap at line ${i + 1}: expected ${events.length + 1}, got ${parsed.seq}`);
        }
        events.push(parsed);
      } catch (err) {
        const isLastNonEmpty = rawLines.slice(i + 1).every((l) => l.trim() === "");
        if (isLastNonEmpty && err instanceof SyntaxError) {
          break;
        }
        throw err;
      }
    }
    if (!fromScratch) {
      const checkpointRaw = await readFile(this.statePath, "utf8").catch(() => "");
      if (checkpointRaw) {
        const checkpoint = JSON.parse(checkpointRaw);
        if (checkpoint.lastSeq > events.length) {
          throw new Error(
            `Checkpoint ahead of events log: checkpoint.lastSeq=${checkpoint.lastSeq} > events=${events.length}`
          );
        }
        let state2 = checkpoint;
        for (const ev of events) {
          if (ev.seq > checkpoint.lastSeq) state2 = applyDomainEvent(state2, ev);
        }
        this.cachedState = state2;
        this.lastSeq = events.length;
        return { state: state2, events };
      }
    }
    let state = null;
    for (const ev of events) state = applyDomainEvent(state, ev);
    this.cachedState = state;
    this.lastSeq = events.length;
    return { state, events };
  }
};

// src/runtime/repo-lock.ts
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir as mkdir2, readFile as readFile2, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { join as join2 } from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
async function resolvePhysicalRepoIdentity(workspacePath) {
  const abs = await realpath(workspacePath).catch(() => workspacePath);
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["--no-optional-locks", "-C", abs, "rev-parse", "--path-format=absolute", "--git-common-dir"],
      { windowsHide: true }
    );
    const commonDir = await realpath(stdout.trim()).catch(() => stdout.trim());
    return {
      isGit: true,
      repoCommonDir: commonDir,
      repoKeyHash: createHash("sha256").update(commonDir.toLowerCase()).digest("hex").slice(0, 16)
    };
  } catch {
    return {
      isGit: false,
      repoCommonDir: abs,
      repoKeyHash: createHash("sha256").update(abs.toLowerCase()).digest("hex").slice(0, 16)
    };
  }
}
async function getProcessStartTime(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (process.platform === "win32") {
    try {
      const { stdout } = await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`
        ],
        { windowsHide: true, timeout: 4e3 }
      );
      const val = stdout.trim();
      return val || null;
    } catch {
      return null;
    }
  }
  try {
    const { stdout } = await execFileAsync("ps", ["-p", String(pid), "-o", "lstart="], {
      timeout: 3e3
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = err.code;
    return code === "EPERM";
  }
}
var PhysicalRepoLockManager = class {
  locksRoot;
  constructor(locksRoot = join2(homedir(), ".dsh-collab", "locks")) {
    this.locksRoot = locksRoot;
  }
  lockDir(repoKeyHash) {
    return join2(this.locksRoot, `${repoKeyHash}.lockdir`);
  }
  lockFile(repoKeyHash) {
    return join2(this.lockDir(repoKeyHash), "owner.json");
  }
  async readOwner(repoKeyHash) {
    try {
      const raw = await readFile2(this.lockFile(repoKeyHash), "utf8");
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  async acquire(input) {
    await mkdir2(this.locksRoot, { recursive: true });
    const dir = this.lockDir(input.repoKeyHash);
    const startTime = await getProcessStartTime(process.pid);
    const tryMkdir = async (epoch) => {
      await mkdir2(dir);
      const rec = {
        ownerId: input.ownerId,
        epoch,
        host: hostname(),
        pid: process.pid,
        processStartTime: startTime,
        runId: input.runId,
        repoCommonDir: input.repoCommonDir,
        acquiredAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await writeFile(this.lockFile(input.repoKeyHash), JSON.stringify(rec, null, 2), "utf8");
      return rec;
    };
    try {
      return await tryMkdir(1);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const existing = await this.readOwner(input.repoKeyHash);
      if (!existing) {
        throw new Error(`REPO_LOCK_BUSY: \u4ED3\u5E93\u9501\u76EE\u5F55\u5B58\u5728\u4F46\u65E0\u6240\u6709\u8005\u8BB0\u5F55 (${dir})\uFF0C\u62D2\u7EDD\u5E76\u53D1\u63A5\u7BA1`, { cause: err });
      }
      if (existing.host === hostname() && isPidAlive(existing.pid)) {
        const currentStart = await getProcessStartTime(existing.pid);
        if (existing.processStartTime === null || currentStart === null || existing.processStartTime === currentStart) {
          throw new Error(
            `REPO_LOCK_BUSY: \u7269\u7406\u4ED3\u5E93\u5DF2\u6709\u6D3B\u52A8\u8FD0\u884C (${existing.runId}\uFF0CPID ${existing.pid})\uFF0C\u8BF7\u7B49\u5F85\u5176\u5B8C\u6210\u6216\u505C\u6B62\u540E\u518D\u53D1\u8D77\u65B0\u8FD0\u884C`,
            { cause: err }
          );
        }
      }
      if (existing.host !== hostname()) {
        throw new Error(
          `REPO_LOCK_BUSY: \u7269\u7406\u4ED3\u5E93\u88AB\u53E6\u4E00\u4E3B\u673A (${existing.host}) \u6301\u6709 (${existing.runId})`,
          { cause: err }
        );
      }
      await rm(dir, { recursive: true, force: true });
      return tryMkdir(existing.epoch + 1);
    }
  }
  async release(repoKeyHash, ownerId, epoch) {
    const existing = await this.readOwner(repoKeyHash);
    if (!existing) return;
    if (existing.ownerId !== ownerId || existing.epoch !== epoch) return;
    await rm(this.lockDir(repoKeyHash), { recursive: true, force: true });
  }
};

// src/runtime/collab-service.ts
var CollabService = class {
  stateDirName;
  lockManager;
  runs = /* @__PURE__ */ new Map();
  drivers = /* @__PURE__ */ new Map();
  catalog = [];
  leaderboards = [];
  battleRecords = [];
  aliases = {};
  listeners = /* @__PURE__ */ new Set();
  noticeCallback;
  activeAbortControllers = /* @__PURE__ */ new Map();
  approvingRuns = /* @__PURE__ */ new Set();
  disposed = false;
  constructor(opts = {}) {
    this.stateDirName = opts.stateDirName ?? ".collab";
    this.lockManager = new PhysicalRepoLockManager(opts.locksRoot);
    this.registerDriver(new FakeWorkerDriver());
  }
  registerDriver(driver) {
    this.drivers.set(driver.id, driver);
  }
  getDriver(id) {
    return this.drivers.get(id);
  }
  setCatalog(catalog) {
    this.catalog = catalog;
  }
  getCatalog() {
    return this.catalog;
  }
  setLeaderboards(entries, aliases = {}) {
    this.leaderboards = entries;
    this.aliases = aliases;
  }
  setBattleRecords(records) {
    this.battleRecords = records;
  }
  onNotice(cb) {
    this.noticeCallback = cb;
    return () => {
      if (this.noticeCallback === cb) this.noticeCallback = void 0;
    };
  }
  subscribeStream(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emitStream(ev) {
    for (const l of this.listeners) {
      try {
        l(ev);
      } catch {
      }
    }
  }
  getCandidates(taskType) {
    return rankCandidatesForTask(taskType, this.catalog, this.leaderboards, this.battleRecords, this.aliases);
  }
  listRuns() {
    return [...this.runs.values()].map((r) => r.state);
  }
  getRun(runId) {
    return this.runs.get(runId)?.state;
  }
  async getTranscript(runId, attemptId, sinceOffset = 0) {
    const entry = this.runs.get(runId);
    if (!entry) return [];
    return entry.store.readTranscript(attemptId, sinceOffset);
  }
  async proposePlan(input) {
    const validation = validatePlanSpec(input.plan, this.catalog);
    if (!validation.valid) {
      throw new Error(
        `PLAN_VALIDATION_FAILED: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`
      );
    }
    const repo = await resolvePhysicalRepoIdentity(input.workspacePath);
    const runId = input.runId ?? `run-${randomUUID().slice(0, 8)}`;
    const runDir = join3(input.workspacePath, this.stateDirName, "runs", runId);
    const store = new RunEventStore(runDir);
    const ownerId = `collab-${process.pid}-${randomUUID().slice(0, 6)}`;
    const lock = await this.lockManager.acquire({
      repoKeyHash: repo.repoKeyHash,
      repoCommonDir: repo.repoCommonDir,
      ownerId,
      runId
    });
    const nodes = {};
    for (const n of input.plan.nodes) {
      nodes[n.id] = {
        nodeId: n.id,
        version: 1,
        status: "planned",
        assignment: n.assignment,
        fallbacks: n.fallbacks,
        swappedFromInitial: false,
        attemptIds: [],
        attemptsUsed: 0,
        hostFeedbackRetriesUsed: 0,
        reviewRoundsUsed: 0,
        askHostCount: 0
      };
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const initialState = {
      schemaVersion: 1,
      runId,
      repoCommonDir: repo.repoCommonDir,
      workspacePath: input.workspacePath,
      captainSessionId: input.captainSessionId,
      integrationBranch: `collab/${runId}`,
      status: "awaiting_approval",
      revision: 1,
      approvedByUser: false,
      paused: false,
      plan: input.plan,
      nodes,
      attempts: {},
      lastSeq: 0,
      epoch: lock.epoch,
      createdAt: now,
      updatedAt: now,
      totalEstimatedSpendUsd: 0,
      softConstraintWarnings: validation.softWarnings
    };
    const ev = await store.append("run.created", { initialState }, { epoch: lock.epoch, runId });
    const state = store.getState();
    this.runs.set(runId, { state, store, repoKeyHash: repo.repoKeyHash, ownerId, lockEpoch: lock.epoch });
    this.emitStream({ channel: "run", runId, seq: ev.seq, data: { type: ev.type, state } });
    return { run: state, softWarnings: validation.softWarnings };
  }
  async revisePlan(input) {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    if (rec.state.revision !== input.expectedRevision) {
      throw new Error(`VERSION_CONFLICT: \u65B9\u6848\u7248\u672C\u5DF2\u53D8\uFF08\u5F53\u524D ${rec.state.revision}\uFF09`);
    }
    if (rec.state.approvedByUser) {
      throw new Error("PLAN_ALREADY_APPROVED: \u5DF2\u6279\u51C6\u7684\u65B9\u6848\u4E0D\u53EF\u901A\u8FC7 revisePlan \u76F4\u63A5\u8986\u76D6");
    }
    const validation = validatePlanSpec(input.plan, this.catalog, rec.state.plan);
    if (!validation.valid) {
      throw new Error(
        `PLAN_VALIDATION_FAILED: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`
      );
    }
    const ev = await rec.store.append("run.plan_revised", { plan: input.plan }, { epoch: rec.lockEpoch, runId: input.runId });
    rec.state = rec.store.getState();
    this.emitStream({ channel: "run", runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
    return { run: rec.state, softWarnings: validation.softWarnings };
  }
  async swapNodeAssignment(input) {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    const current = rec.state.nodes[input.nodeId];
    if (!current) throw new Error(`NODE_NOT_FOUND: ${input.nodeId}`);
    const nextNode = swapUnstartedAssignment(current, input.expectedVersion, input.nextRoute, input.reason);
    const ev = await rec.store.append(
      "node.assignment_swapped",
      { nodeId: input.nodeId, nodeState: nextNode },
      { epoch: rec.lockEpoch, runId: input.runId }
    );
    rec.state = rec.store.getState();
    this.emitStream({ channel: "run", runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
    return rec.state;
  }
  /** Approve plan with mandatory hash & revision binding (triggered ONLY by user UI/explicit action). */
  async approveAndRun(input) {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    if (rec.state.approvedByUser || this.approvingRuns.has(input.runId)) {
      return rec.state;
    }
    if (input.captainSessionId && rec.state.captainSessionId !== input.captainSessionId) {
      throw new Error("UNAUTHORIZED_APPROVAL: \u4F1A\u8BDD\u8EAB\u4EFD\u4E0D\u5339\u914D\uFF0C\u62D2\u7EDD\u6279\u51C6");
    }
    if (rec.state.revision !== input.expectedRevision) {
      throw new Error(`REVISION_MISMATCH: expected ${input.expectedRevision}, actual ${rec.state.revision}`);
    }
    const computedHash = computePlanFreezeHash(rec.state.plan);
    if (computedHash !== input.planHash) {
      throw new Error(`PLAN_HASH_MISMATCH: \u65B9\u6848\u5185\u5BB9\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u6279\u51C6`);
    }
    this.approvingRuns.add(input.runId);
    try {
      const ev = await rec.store.append("run.approved", { planHash: computedHash }, { epoch: rec.lockEpoch, runId: input.runId });
      rec.state = rec.store.getState();
      this.emitStream({ channel: "run", runId: input.runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
      void this.driveRun(input.runId);
      return rec.state;
    } finally {
      this.approvingRuns.delete(input.runId);
    }
  }
  async driveRun(runId) {
    const rec = this.runs.get(runId);
    if (!rec || this.disposed) return;
    while (!this.disposed) {
      const state = rec.state;
      if (!state.approvedByUser || state.paused || state.status !== "running") break;
      const readyIds = computeReadyNodeIds(state.plan.nodes, state.nodes);
      for (const nodeId of readyIds) {
        const nodeState = transitionNodeStatus(rec.state.nodes[nodeId], "ready");
        const ev = await rec.store.append(
          "node.status_changed",
          { nodeId, nodeState },
          { epoch: rec.lockEpoch, runId }
        );
        rec.state = rec.store.getState();
        this.emitStream({ channel: "run", runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
      }
      const toRun = Object.values(rec.state.nodes).filter((n) => n.status === "ready");
      if (toRun.length === 0) {
        const allTerminal = Object.values(rec.state.nodes).every((n) => TERMINAL_NODE_STATUSES.has(n.status));
        if (allTerminal) {
          const allOk = Object.values(rec.state.nodes).every((n) => n.status === "succeeded" || n.status === "skipped");
          const nextStatus = allOk ? "awaiting_acceptance" : "needs_attention";
          const ev = await rec.store.append(
            "run.status_changed",
            { status: nextStatus },
            { epoch: rec.lockEpoch, runId }
          );
          rec.state = rec.store.getState();
          this.emitStream({ channel: "run", runId, seq: ev.seq, data: { type: ev.type, state: rec.state } });
          await this.emitWakeupNotice(
            rec.state,
            allOk ? `\u534F\u4F5C\u8FD0\u884C ${runId} \u6240\u6709\u6B65\u9AA4\u5DF2\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u7ED3\u679C\u5E76\u5411\u7528\u6237\u6C47\u62A5\u603B\u9A8C\u6536\u3002` : `\u534F\u4F5C\u8FD0\u884C ${runId} \u90E8\u5206\u6B65\u9AA4\u5931\u8D25\u5E76\u8FDB\u5165\u5F85\u5904\u7406\u72B6\u6001\uFF0C\u8BF7\u67E5\u770B\u5E76\u51B3\u5B9A\u4E0B\u4E00\u6B65\u5904\u7406\u3002`
          );
          await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch);
        }
        break;
      }
      await Promise.all(toRun.map((n) => this.executeNode(runId, n.nodeId)));
    }
  }
  async executeNode(runId, nodeId) {
    const rec = this.runs.get(runId);
    if (!rec) return;
    const planNode = rec.state.plan.nodes.find((n) => n.id === nodeId);
    const nodeRt = rec.state.nodes[nodeId];
    if (!planNode || !nodeRt || nodeRt.status !== "ready") return;
    const attemptId = `att-${randomUUID().slice(0, 8)}`;
    const locked = lockNodeForAttempt(nodeRt, nodeRt.version, attemptId);
    const lockEv = await rec.store.append(
      "node.locked_for_attempt",
      { nodeId, nodeState: locked },
      { epoch: rec.lockEpoch, runId, attemptId }
    );
    rec.state = rec.store.getState();
    this.emitStream({ channel: "run", runId, seq: lockEv.seq, data: { type: lockEv.type, state: rec.state } });
    const attempt = {
      id: attemptId,
      nodeId,
      attemptNumber: locked.attemptsUsed,
      route: locked.assignment,
      status: "running",
      isFallback: false,
      startedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const startEv = await rec.store.append("attempt.started", { attempt }, { epoch: rec.lockEpoch, runId, attemptId });
    rec.state = rec.store.getState();
    this.emitStream({ channel: "run", runId, seq: startEv.seq, data: { type: startEv.type, state: rec.state } });
    const driver = this.getDriver(locked.assignment.agent);
    if (!driver) {
      const ended = {
        ...attempt,
        status: "ended",
        outcome: "errored",
        errorKind: "unknown",
        errorMessage: `Driver "${locked.assignment.agent}" is not registered`,
        endedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await rec.store.append("attempt.ended", { attempt: ended }, { epoch: rec.lockEpoch, runId, attemptId });
      const failedNode = transitionNodeStatus({ ...rec.state.nodes[nodeId], activeAttemptId: void 0 }, "failed");
      await rec.store.append("node.status_changed", { nodeId, nodeState: failedNode }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState();
      return;
    }
    const abortController = new AbortController();
    this.activeAbortControllers.set(attemptId, abortController);
    let failed = false;
    let errorMsg = "";
    try {
      const session = await driver.start(
        {
          attemptId,
          runId,
          nodeId,
          route: locked.assignment,
          cwd: rec.state.workspacePath,
          permission: planNode.permission,
          briefPath: join3(rec.state.workspacePath, this.stateDirName, "runs", runId, `${nodeId}.brief.md`),
          promptText: planNode.brief,
          captainSessionId: rec.state.captainSessionId
        },
        abortController.signal
      );
      for await (const ev of session.events) {
        if (ev.kind === "error") {
          failed = true;
          errorMsg = ev.message;
        }
        const text = ev.kind === "message_delta" || ev.kind === "thinking_delta" ? ev.text : ev.kind === "tool_call" ? `${ev.toolName} ${ev.argsSummary ?? ""}`.trim() : ev.kind === "tool_result" ? `${ev.toolName}: ${ev.ok ? "ok" : "fail"} ${ev.summary ?? ""}`.trim() : ev.kind === "file_change" ? `${ev.op} ${ev.path}` : ev.kind === "error" ? ev.message : ev.kind === "turn_end" ? ev.summary ?? `exit ${ev.exitCode}` : `tokens=${ev.inputTokens}/${ev.outputTokens}`;
        const item = await rec.store.appendTranscript(attemptId, {
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          kind: ev.kind === "usage" || ev.kind === "turn_end" ? "status" : ev.kind,
          text
        });
        this.emitStream({
          channel: "transcript",
          runId,
          attemptId,
          offset: item.offset,
          data: item
        });
      }
    } catch (err) {
      failed = true;
      errorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      this.activeAbortControllers.delete(attemptId);
    }
    const endedAttempt = {
      ...attempt,
      status: "ended",
      outcome: failed ? "errored" : "delivered",
      ...failed ? { errorKind: "task_failure", errorMessage: errorMsg } : {},
      endedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await rec.store.append("attempt.ended", { attempt: endedAttempt }, { epoch: rec.lockEpoch, runId, attemptId });
    rec.state = rec.store.getState();
    if (failed) {
      const failedState = transitionNodeStatus({ ...rec.state.nodes[nodeId], activeAttemptId: void 0 }, "failed");
      const nodeEv = await rec.store.append(
        "node.status_changed",
        { nodeId, nodeState: failedState },
        { epoch: rec.lockEpoch, runId }
      );
      rec.state = rec.store.getState();
      this.emitStream({ channel: "run", runId, seq: nodeEv.seq, data: { type: nodeEv.type, state: rec.state } });
      const blockedIds = computeDownstreamBlockedIds(nodeId, rec.state.plan.nodes, rec.state.nodes);
      for (const bId of blockedIds) {
        const bNode = transitionNodeStatus({ ...rec.state.nodes[bId], blockedBy: [nodeId] }, "blocked");
        await rec.store.append("node.status_changed", { nodeId: bId, nodeState: bNode }, { epoch: rec.lockEpoch, runId });
      }
      rec.state = rec.store.getState();
    } else {
      const verifyingState = transitionNodeStatus({ ...rec.state.nodes[nodeId], activeAttemptId: void 0 }, "verifying");
      await rec.store.append("node.status_changed", { nodeId, nodeState: verifyingState }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState();
      const mergingState = transitionNodeStatus(rec.state.nodes[nodeId], "merging");
      await rec.store.append("node.status_changed", { nodeId, nodeState: mergingState }, { epoch: rec.lockEpoch, runId });
      rec.state = rec.store.getState();
      const succeededState = transitionNodeStatus(rec.state.nodes[nodeId], "succeeded");
      const nodeEv = await rec.store.append(
        "node.status_changed",
        { nodeId, nodeState: succeededState },
        { epoch: rec.lockEpoch, runId }
      );
      rec.state = rec.store.getState();
      this.emitStream({ channel: "run", runId, seq: nodeEv.seq, data: { type: nodeEv.type, state: rec.state } });
    }
  }
  async emitWakeupNotice(state, text) {
    if (!this.noticeCallback) return;
    await this.noticeCallback({
      noticeId: `${state.runId}:${state.lastSeq}`,
      runId: state.runId,
      captainSessionId: state.captainSessionId,
      text
    });
  }
  async dispose() {
    this.disposed = true;
    for (const ctrl of this.activeAbortControllers.values()) {
      ctrl.abort();
    }
    this.activeAbortControllers.clear();
    for (const rec of this.runs.values()) {
      await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch).catch(() => {
      });
    }
  }
};

// src/server/command.ts
import { createUserMessage } from "@deepseek-ai/dsh-llm";
var COLLAB_COMMAND = "collab";
var COLLAB_GESTURE = /^\/collab(?=$|[\t\n\r ])/u;
function parseCollabGoalFromMessages(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg || msg.source?.kind !== "user") continue;
    for (const block of msg.content ?? []) {
      if (block.type !== "text" || typeof block.text !== "string") continue;
      const trimmed = block.text.trimStart();
      if (COLLAB_GESTURE.test(trimmed)) {
        return trimmed.slice(COLLAB_COMMAND.length + 1).trim();
      }
    }
  }
  return void 0;
}
function installCollabCommands(ctx) {
  ctx.inject(["commands"], (cmdCtx) => {
    cmdCtx.effect(() => {
      if (!cmdCtx.commands) return;
      return cmdCtx.commands.register({
        name: COLLAB_COMMAND,
        description: "Plan and orchestrate a task across local coding CLIs and DSH models",
        input: { hint: "<goal>" },
        handler(invocation) {
          const goal = invocation.rawInput.trim();
          if (goal === "") {
            return { kind: "error", text: `Usage: /${COLLAB_COMMAND} <goal>` };
          }
          invocation.agent.followup(
            createUserMessage({
              content: [{ type: "text", text: `/${COLLAB_COMMAND} ${goal}` }],
              source: { kind: "user" }
            })
          );
          return {
            kind: "success",
            text: "Collab coordinator activated \u2014 inspecting available agents and drafting plan."
          };
        }
      });
    }, "dsh-collab: slash command");
  });
  ctx.effect(() => {
    return ctx.on("agent/pre-step", async (payload, next) => {
      if (payload?.messages && parseCollabGoalFromMessages(payload.messages) !== void 0) {
      }
      return next();
    });
  }, "dsh-collab: gesture boundary");
}

// src/server/notices.ts
import { createUserMessage as createUserMessage2 } from "@deepseek-ai/dsh-llm";
function buildNoticeSource(agent) {
  const version = agent.session?.header?.version;
  if (typeof version === "number" && Number.isSafeInteger(version) && version >= 3) {
    return { kind: "dsh-collab" };
  }
  return { kind: "plugin", plugin: "@tubo233/dsh-collab" };
}
var DurableNoticeRelay = class {
  deliveredIds = /* @__PURE__ */ new Set();
  pendingBySession = /* @__PURE__ */ new Map();
  enqueueOrDeliver(ctx, notice) {
    if (this.deliveredIds.has(notice.noticeId)) return true;
    const captain = ctx.agents.get(notice.captainSessionId);
    if (captain) {
      try {
        captain.steer(
          createUserMessage2({
            content: [{ type: "text", text: notice.text }],
            source: buildNoticeSource(captain)
          })
        );
        this.deliveredIds.add(notice.noticeId);
        return true;
      } catch (err) {
        ctx.logger.warn(`dsh-collab: steer failed for ${notice.captainSessionId}: ${String(err)}`);
      }
    }
    const list = this.pendingBySession.get(notice.captainSessionId) ?? [];
    if (!list.some((n) => n.noticeId === notice.noticeId)) {
      list.push({ ...notice, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
      this.pendingBySession.set(notice.captainSessionId, list);
    }
    return false;
  }
  flushForAgent(ctx, agent) {
    const queue = this.pendingBySession.get(agent.id);
    if (!queue || queue.length === 0) return 0;
    let delivered = 0;
    const remaining = [];
    for (const notice of queue) {
      if (this.deliveredIds.has(notice.noticeId)) continue;
      try {
        agent.steer(
          createUserMessage2({
            content: [{ type: "text", text: notice.text }],
            source: buildNoticeSource(agent)
          })
        );
        this.deliveredIds.add(notice.noticeId);
        delivered += 1;
      } catch {
        remaining.push(notice);
      }
    }
    if (remaining.length > 0) this.pendingBySession.set(agent.id, remaining);
    else this.pendingBySession.delete(agent.id);
    return delivered;
  }
  hasDelivered(noticeId) {
    return this.deliveredIds.has(noticeId);
  }
  pendingCount(sessionId) {
    if (sessionId) return this.pendingBySession.get(sessionId)?.length ?? 0;
    let total = 0;
    for (const list of this.pendingBySession.values()) total += list.length;
    return total;
  }
};

// src/server/prompt.ts
var COLLAB_PROMPT_VERSION = "v1";
var COLLAB_HOST_PROMPT_SECTION = `Collab Workbench host protocol (${COLLAB_PROMPT_VERSION}):
1. You act as the Host Coordinator when the user requests multi-agent collaboration (including /collab) or asks to inspect/revise a staged or active workflow.
2. Dynamic state never lives in this prompt: call collab_get_roster to inspect available local CLIs and DSH-configured models, and call collab_get_candidates(taskType) to fetch evidence-ranked candidates before assigning steps.
3. Submit a structured execution graph using collab_propose_plan. Respect pinned user assignments (pinnedByUser=true) without altering them. Every command (setup, acceptance, finalChecks, allowedCommands) and protectedPaths list must be explicit and accurate to the workspace.
4. Never start execution in the planning turn. Present a clear plain-language summary of the plan, risks, and open questions, then stop and wait for explicit user approval in the DSH UI card or next user turn.
5. After approval, the deterministic scheduler isolates writes in per-step worktrees, executes verification commands, and wakes you automatically via control notices when human attention, triage, or final acceptance is required. Use collab_status or collab_triage only when responding to an active run or user request.
6. Worker sub-sessions must never call host planning tools (collab_propose_plan, collab_revise_plan, collab_triage).`;
var COLLAB_HOST_PROMPT_SHA256 = sha256Hex(COLLAB_HOST_PROMPT_SECTION);
function installCollabSystemPrompt(ctx, isCollabWorker) {
  return ctx.systemPrompt.section({
    name: "dsh-collab:host-protocol",
    order: 118,
    text: ({ agent }) => {
      if (isCollabWorker(agent)) {
        return "You are a Collab Worker executing one isolated step. Follow the task brief file in .collab-node/brief.md, write progress notes in .collab-node/progress.md, and never modify .git or invoke host planning tools.";
      }
      return COLLAB_HOST_PROMPT_SECTION;
    }
  });
}

// src/server/tools.ts
import { defineTool } from "@deepseek-ai/dsh-tools";
function assertHostCaller(agent, isWorker) {
  if (!agent) throw new Error("collab tools require an active calling agent");
  if (isWorker(agent)) {
    throw new Error("UNAUTHORIZED: collab worker sub-sessions cannot invoke host coordination tools");
  }
  return agent;
}
function registerCollabTools(ctx, service, isWorker) {
  const disposers = [];
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_get_roster",
        description: "List all enabled local CLI agents, DSH-configured models, and credential readiness.",
        parameters: {},
        async execute(_args, exec) {
          assertHostCaller(exec.agent, isWorker);
          return {
            catalog: service.getCatalog()
          };
        }
      })
    )
  );
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_get_candidates",
        description: "Rank ready agents and DSH models for a given taskType using leaderboard data and local records.",
        parameters: {
          taskType: { type: "string", required: true, description: "Task type enum value." }
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const taskType = String(args.taskType ?? "implementation");
          return {
            taskType,
            candidates: service.getCandidates(taskType).slice(0, 8)
          };
        }
      })
    )
  );
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_propose_plan",
        description: "Submit a structured collaboration plan DAG for user review. Never executes before user approval.",
        parameters: {
          plan: { type: "object", required: true, description: "Full PlanSpec JSON object." }
        },
        async execute(args, exec) {
          const captain = assertHostCaller(exec.agent, isWorker);
          const workspacePath = captain.session.header.cwd ?? process.cwd();
          const plan = args.plan;
          const { run, softWarnings } = await service.proposePlan({
            workspacePath,
            captainSessionId: captain.id,
            plan
          });
          return {
            runId: run.runId,
            revision: run.revision,
            planHash: computePlanFreezeHash(run.plan),
            status: run.status,
            softWarnings,
            message: "Plan staged awaiting user approval in the Collab panel."
          };
        }
      })
    )
  );
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_revise_plan",
        description: "Revise an unapproved staged plan while respecting pinned user assignments.",
        parameters: {
          runId: { type: "string", required: true },
          expectedRevision: { type: "number", required: true },
          plan: { type: "object", required: true }
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const { run, softWarnings } = await service.revisePlan({
            runId: String(args.runId),
            expectedRevision: Number(args.expectedRevision),
            plan: args.plan
          });
          return {
            runId: run.runId,
            revision: run.revision,
            planHash: computePlanFreezeHash(run.plan),
            status: run.status,
            softWarnings
          };
        }
      })
    )
  );
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_status",
        description: "Inspect current run status, step states, and verification evidence.",
        parameters: {
          runId: { type: "string", description: "Optional runId; omits to list active runs." }
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          if (typeof args.runId === "string" && args.runId.trim() !== "") {
            return { run: service.getRun(args.runId.trim()) ?? null };
          }
          return { runs: service.listRuns() };
        }
      })
    )
  );
  disposers.push(
    ctx.tools.register(
      defineTool({
        name: "collab_triage",
        description: "Record host triage guidance for a blocked or failed step.",
        parameters: {
          runId: { type: "string", required: true },
          nodeId: { type: "string", required: true },
          recommendation: { type: "string", required: true }
        },
        async execute(args, exec) {
          assertHostCaller(exec.agent, isWorker);
          const run = service.getRun(String(args.runId));
          if (!run) throw new Error(`RUN_NOT_FOUND: ${String(args.runId)}`);
          return {
            accepted: true,
            runId: run.runId,
            nodeId: String(args.nodeId),
            recommendation: String(args.recommendation)
          };
        }
      })
    )
  );
  return () => {
    for (const d of disposers.reverse()) d();
  };
}

// src/server/web-routes.ts
async function readJsonBody(req, maxBytes = 1e6) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error("PAYLOAD_TOO_LARGE");
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  const parsed = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("INVALID_JSON_OBJECT");
  }
  return parsed;
}
function sendJson(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(body));
}
function checkAuth(ctx, req) {
  const gate = ctx.get("connection");
  if (!gate) return 503;
  if (typeof gate.admit === "function") {
    const res = gate.admit(req);
    if (res?.rejection !== void 0) return res.rejection;
    return null;
  }
  if (typeof gate.requestRejection === "function") {
    const rej = gate.requestRejection(req);
    if (rej !== void 0) return rej;
    return null;
  }
  return 503;
}
function registerCollabWebRoutes(ctx, service) {
  const webServer = ctx.get("webServer") ?? ctx.get("httpServer");
  if (!webServer) return () => {
  };
  const routeDisposers = [];
  const registerAuthed = (kind, path, handler) => {
    routeDisposers.push(
      webServer.register({
        kind,
        path,
        async handler(req, res) {
          const rej = checkAuth(ctx, req);
          if (rej !== null) {
            sendJson(res, rej, { error: rej === 503 ? "authentication unavailable" : rej === 401 ? "unauthorized" : "forbidden" });
            return;
          }
          await handler(req, res);
        }
      })
    );
  };
  registerAuthed("exact", "/api/dsh-collab/state", (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const runId = url.searchParams.get("runId");
    if (runId) {
      const run = service.getRun(runId);
      if (!run) return sendJson(res, 404, { error: "run not found" });
      return sendJson(res, 200, { run, planHash: computePlanFreezeHash(run.plan) });
    }
    const runs = service.listRuns().map((r) => ({
      ...r,
      computedPlanHash: computePlanFreezeHash(r.plan)
    }));
    sendJson(res, 200, { runs, catalog: service.getCatalog() });
  });
  registerAuthed("exact", "/api/dsh-collab/transcript", async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const runId = url.searchParams.get("runId") ?? "";
    const attemptId = url.searchParams.get("attemptId") ?? "";
    const sinceOffset = Number(url.searchParams.get("sinceOffset") ?? "0") || 0;
    const items = await service.getTranscript(runId, attemptId, sinceOffset);
    sendJson(res, 200, { runId, attemptId, items });
  });
  registerAuthed("exact", "/api/dsh-collab/approve", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const run = await service.approveAndRun({
        runId: String(body.runId ?? ""),
        planHash: String(body.planHash ?? ""),
        expectedRevision: Number(body.expectedRevision ?? 0),
        captainSessionId: typeof body.captainSessionId === "string" ? body.captainSessionId : void 0
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/swap", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const run = await service.swapNodeAssignment({
        runId: String(body.runId ?? ""),
        nodeId: String(body.nodeId ?? ""),
        expectedVersion: Number(body.expectedVersion ?? 0),
        nextRoute: body.nextRoute,
        reason: typeof body.reason === "string" ? body.reason : void 0
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/stream", (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const filterRunId = url.searchParams.get("runId");
    const sinceSeq = Number(url.searchParams.get("sinceSeq") ?? "0") || 0;
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no"
    });
    res.flushHeaders?.();
    res.write(": ready\n\n");
    if (filterRunId) {
      const run = service.getRun(filterRunId);
      if (run && run.lastSeq > sinceSeq) {
        res.write(`event: snapshot
data: ${JSON.stringify({ run, throughSeq: run.lastSeq })}

`);
      }
    } else {
      const runs = service.listRuns();
      res.write(`event: snapshot
data: ${JSON.stringify({ runs })}

`);
    }
    const unsub = service.subscribeStream((ev) => {
      if (filterRunId && ev.runId !== filterRunId) return;
      res.write(`event: ${ev.channel}
data: ${JSON.stringify(ev)}

`);
    });
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(": heartbeat\n\n");
    }, 15e3);
    const cleanup = () => {
      clearInterval(heartbeat);
      unsub();
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
  });
  return () => {
    for (const d of routeDisposers.reverse()) d();
  };
}

// src/server/index.ts
var name = "dsh-collab";
var inject = ["tools", "llm", "subagents", "systemPrompt", "agents"];
var Config = z.object({
  stateDir: z.string().default(".collab"),
  slashCommand: z.boolean().default(true),
  maxConcurrentSteps: z.natural().min(1).default(3),
  defaultQuotaMode: z.union([z.const("wait"), z.const("fallback"), z.const("wait-up-to")]).default("wait-up-to"),
  defaultQuotaMinutes: z.natural().min(1).default(30)
});
function apply(ctx, config = {}) {
  const stateDir = config.stateDir ?? ".collab";
  const service = new CollabService({ stateDirName: stateDir });
  const noticeRelay = new DurableNoticeRelay();
  const workerSessions = /* @__PURE__ */ new Set();
  const isWorker = (agent) => {
    if (!agent) return false;
    if (workerSessions.has(agent.id)) return true;
    return false;
  };
  ctx.effect(() => {
    const offNotice = service.onNotice(async (notice) => {
      noticeRelay.enqueueOrDeliver(ctx, notice);
    });
    return () => {
      offNotice();
      void service.dispose();
    };
  }, "dsh-collab: service lifecycle");
  ctx.effect(() => installCollabSystemPrompt(ctx, isWorker), "dsh-collab: system prompt");
  ctx.effect(() => registerCollabTools(ctx, service, isWorker), "dsh-collab: host tools");
  if (config.slashCommand ?? true) {
    installCollabCommands(ctx);
  }
  ctx.effect(() => {
    const offCreated = ctx.on("agent/created", (payload) => {
      if (payload?.agent) noticeRelay.flushForAgent(ctx, payload.agent);
    });
    for (const agent of ctx.agents.list()) {
      noticeRelay.flushForAgent(ctx, agent);
    }
    return offCreated;
  }, "dsh-collab: agent notice hydration");
  let webMounted = false;
  let disposeWeb;
  const tryMountWeb = () => {
    if (webMounted) return;
    const hasWeb = ctx.get("webServer") !== void 0 || ctx.get("httpServer") !== void 0;
    if (!hasWeb) return;
    webMounted = true;
    disposeWeb = registerCollabWebRoutes(ctx, service);
  };
  tryMountWeb();
  ctx.effect(() => {
    const offService = ctx.on("internal/service", (svcName) => {
      if (svcName === "webServer" || svcName === "httpServer") tryMountWeb();
    });
    return () => {
      offService();
      disposeWeb?.();
    };
  }, "dsh-collab: web routes");
}
export {
  Config,
  apply,
  inject,
  name
};
