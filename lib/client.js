window.__ModuleLoader__.load({
  id: "@tubo233/dsh-collab",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    if (typeof document !== "undefined" && document.querySelector('style[data-plugin="@tubo233/dsh-collab"]') === null) {
      var styleTag = document.createElement("style");
      styleTag.dataset.plugin = "@tubo233/dsh-collab";
      styleTag.textContent = ".dsh-collab-root {\n  --bg: var(--dsw-alias-bg-base, oklch(0.982 0.002 255));\n  --surface: var(--dsw-alias-bg-layer-1, oklch(1 0 0));\n  --sunken: var(--dsw-alias-bg-layer-2, oklch(0.965 0.003 255));\n  --hover: oklch(0.948 0.004 255);\n  --border: var(--dsw-alias-border-subtle, oklch(0.912 0.004 255));\n  --border-strong: oklch(0.84 0.006 255);\n  --text: var(--dsw-alias-label-primary, oklch(0.23 0.012 260));\n  --text-2: var(--dsw-alias-label-secondary, oklch(0.44 0.013 260));\n  --text-3: var(--dsw-alias-label-tertiary, oklch(0.52 0.012 260));\n  --ink: oklch(0.23 0.012 260);\n  --on-ink: oklch(0.985 0 0);\n  --accent: var(--dsw-alias-accent-primary, oklch(0.54 0.16 256));\n  --accent-soft: oklch(0.955 0.025 256);\n  --quota: oklch(0.5 0.05 235);\n  --quota-bg: oklch(0.955 0.012 235);\n  --human: oklch(0.5 0.11 62);\n  --human-bg: oklch(0.968 0.038 82);\n  --ok: oklch(0.5 0.12 152);\n  --ok-bg: oklch(0.962 0.03 152);\n  --fail: oklch(0.53 0.19 27);\n  --fail-bg: oklch(0.962 0.022 27);\n  --idle: oklch(0.56 0.01 260);\n\n  --ty-plan: oklch(0.52 0.16 340);\n  --ty-plan-bg: oklch(0.958 0.025 340);\n  --ty-plan-fg: oklch(0.47 0.15 340);\n\n  --ty-impl: oklch(0.52 0.16 258);\n  --ty-impl-bg: oklch(0.958 0.025 258);\n  --ty-impl-fg: oklch(0.47 0.15 258);\n\n  --ty-test: oklch(0.5 0.12 150);\n  --ty-test-bg: oklch(0.958 0.03 150);\n  --ty-test-fg: oklch(0.44 0.11 150);\n\n  --ty-review: oklch(0.5 0.17 292);\n  --ty-review-bg: oklch(0.958 0.028 292);\n  --ty-review-fg: oklch(0.46 0.16 292);\n\n  --ty-docs: oklch(0.5 0.09 205);\n  --ty-docs-bg: oklch(0.958 0.025 205);\n  --ty-docs-fg: oklch(0.44 0.08 205);\n\n  --ty-check: oklch(0.48 0.012 260);\n  --ty-check-bg: oklch(0.955 0.004 260);\n  --ty-check-fg: oklch(0.42 0.012 260);\n\n  --ty-human: oklch(0.5 0.11 62);\n  --ty-human-bg: oklch(0.968 0.038 82);\n  --ty-human-fg: oklch(0.45 0.1 62);\n\n  color: var(--text);\n  font-size: 14px;\n  line-height: 1.6;\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  box-sizing: border-box;\n}\n\n@media (prefers-color-scheme: dark) {\n  .dsh-collab-root {\n    --bg: var(--dsw-alias-bg-base, oklch(0.165 0.006 260));\n    --surface: var(--dsw-alias-bg-layer-1, oklch(0.2 0.007 260));\n    --sunken: var(--dsw-alias-bg-layer-2, oklch(0.18 0.006 260));\n    --hover: oklch(0.24 0.008 260);\n    --border: var(--dsw-alias-border-subtle, oklch(0.28 0.008 260));\n    --border-strong: oklch(0.37 0.01 260);\n    --text: var(--dsw-alias-label-primary, oklch(0.94 0.004 260));\n    --text-2: var(--dsw-alias-label-secondary, oklch(0.77 0.01 260));\n    --text-3: var(--dsw-alias-label-tertiary, oklch(0.68 0.01 260));\n    --ink: oklch(0.94 0.004 260);\n    --on-ink: oklch(0.18 0.006 260);\n    --accent-soft: oklch(0.27 0.05 256);\n    --ty-plan-bg: oklch(0.27 0.05 340);\n    --ty-plan-fg: oklch(0.83 0.09 340);\n    --ty-impl-bg: oklch(0.27 0.05 258);\n    --ty-impl-fg: oklch(0.83 0.09 258);\n    --ty-test-bg: oklch(0.27 0.045 150);\n    --ty-test-fg: oklch(0.83 0.09 150);\n    --ty-review-bg: oklch(0.27 0.05 292);\n    --ty-review-fg: oklch(0.83 0.09 292);\n    --ty-docs-bg: oklch(0.27 0.04 205);\n    --ty-docs-fg: oklch(0.83 0.07 205);\n    --ty-check-bg: oklch(0.26 0.006 260);\n    --ty-check-fg: oklch(0.82 0.01 260);\n    --ty-human-bg: oklch(0.27 0.045 75);\n    --ty-human-fg: oklch(0.85 0.1 78);\n  }\n}\n\n.ty-plan { --tc: var(--ty-plan); --tc-bg: var(--ty-plan-bg); --tc-fg: var(--ty-plan-fg); }\n.ty-impl { --tc: var(--ty-impl); --tc-bg: var(--ty-impl-bg); --tc-fg: var(--ty-impl-fg); }\n.ty-test { --tc: var(--ty-test); --tc-bg: var(--ty-test-bg); --tc-fg: var(--ty-test-fg); }\n.ty-review { --tc: var(--ty-review); --tc-bg: var(--ty-review-bg); --tc-fg: var(--ty-review-fg); }\n.ty-docs { --tc: var(--ty-docs); --tc-bg: var(--ty-docs-bg); --tc-fg: var(--ty-docs-fg); }\n.ty-check { --tc: var(--ty-check); --tc-bg: var(--ty-check-bg); --tc-fg: var(--ty-check-fg); }\n.ty-human { --tc: var(--ty-human); --tc-bg: var(--ty-human-bg); --tc-fg: var(--ty-human-fg); }\n\n.dsh-collab-card {\n  border: 1px solid var(--border);\n  border-radius: 10px;\n  background: var(--surface);\n  padding: 12px 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.dsh-collab-btn-primary {\n  background: var(--ink);\n  color: var(--on-ink);\n  border: none;\n  border-radius: 6px;\n  padding: 6px 12px;\n  font-size: 13px;\n  font-weight: 500;\n  cursor: pointer;\n}\n\n.dsh-collab-btn-primary:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n\n.dsh-collab-btn-ghost {\n  background: transparent;\n  color: var(--text);\n  border: 1px solid var(--border-strong);\n  border-radius: 6px;\n  padding: 6px 12px;\n  font-size: 13px;\n  cursor: pointer;\n}\n\n.dsh-collab-node {\n  border-radius: 10px;\n  background: var(--surface);\n  border: 1.5px dashed var(--border-strong);\n  padding: 8px 10px;\n  text-align: left;\n  cursor: pointer;\n}\n\n.dsh-collab-node.run {\n  border: 2px solid var(--tc);\n}\n\n.dsh-collab-node.blink {\n  animation: dshCollabBlink 1.4s ease-in-out infinite;\n}\n\n.dsh-collab-node.done {\n  border: 1.5px solid var(--tc);\n  background: var(--tc-bg);\n}\n\n.dsh-collab-node.fail {\n  border: 2px solid var(--fail);\n}\n\n.dsh-collab-node.human {\n  border: 2px solid var(--human);\n}\n\n@keyframes dshCollabBlink {\n  0%, 100% { box-shadow: 0 0 0 0 transparent; }\n  50% { box-shadow: 0 0 0 5px color-mix(in oklch, var(--tc) 28%, transparent); }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .dsh-collab-node.blink {\n    animation: none;\n    box-shadow: 0 0 0 3px color-mix(in oklch, var(--tc) 28%, transparent);\n  }\n}\n\n.dsh-collab-badge {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 20px;\n  height: 20px;\n  border-radius: 6px;\n  border: 1px solid var(--border-strong);\n  background: var(--surface);\n  color: var(--text);\n  font-size: 10px;\n  font-weight: 600;\n}\n";
      document.head.appendChild(styleTag);
    }
    (function() {
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  COLLAB_TAB_ID: () => COLLAB_TAB_ID,
  COLLAB_TAB_KIND: () => COLLAB_TAB_KIND,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/components/ChatRunCard.tsx
var import_react = require("react");

// src/core/dag.ts
function computeLongestPathDepths(nodes) {
  const byId = /* @__PURE__ */ new Map();
  for (const node of nodes) byId.set(node.id, node);
  const memo = /* @__PURE__ */ new Map();
  const visiting = /* @__PURE__ */ new Set();
  function depth(id) {
    const cached = memo.get(id);
    if (cached !== void 0) return cached;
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
function layoutBatchColumns(nodes) {
  const depths = computeLongestPathDepths(nodes);
  const cols = /* @__PURE__ */ new Map();
  for (const node of nodes) {
    const col = depths.get(node.id) ?? 0;
    const list = cols.get(col) ?? [];
    list.push(node.id);
    cols.set(col, list);
  }
  return [...cols.entries()].sort((a, b) => a[0] - b[0]).map(([columnIndex, nodeIds]) => ({ columnIndex, nodeIds }));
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

// src/core/ui-rules.ts
function typeKeyOf(node) {
  if (node.kind === "check") return "check";
  if (node.kind === "human") return "human";
  switch (node.taskType) {
    case "planning":
    case "research":
      return "plan";
    case "implementation":
    case "frontend":
    case "refactor":
    case "mechanical":
      return "impl";
    case "testing":
    case "debugging":
      return "test";
    case "review":
      return "review";
    case "docs":
      return "docs";
  }
}
function typeLabelZh(node) {
  if (node.kind === "check") return "\u547D\u4EE4\u68C0\u67E5";
  if (node.kind === "human") return "\u4EBA\u5DE5\u786E\u8BA4";
  switch (node.taskType) {
    case "planning":
      return "\u89C4\u5212";
    case "research":
      return "\u8C03\u7814";
    case "implementation":
      return "\u5B9E\u73B0";
    case "frontend":
      return "\u524D\u7AEF";
    case "refactor":
      return "\u91CD\u6784";
    case "mechanical":
      return "\u6279\u91CF\u8C03\u6574";
    case "testing":
      return "\u6D4B\u8BD5";
    case "debugging":
      return "\u8C03\u8BD5";
    case "review":
      return "\u8BC4\u5BA1";
    case "docs":
      return "\u6587\u6863";
  }
}
function nodeVisual(status, connected = true) {
  switch (status) {
    case "planned":
      return { className: "idle", labelZh: "\u672A\u5F00\u59CB", labelEn: "Pending", blink: false, badgeIcon: "none" };
    case "ready":
      return { className: "idle", labelZh: "\u5C31\u7EEA", labelEn: "Ready", blink: false, badgeIcon: "none" };
    case "active":
      return { className: "run", labelZh: "\u8FDB\u884C\u4E2D", labelEn: "Running", blink: connected, badgeIcon: "none" };
    case "verifying":
      return { className: "run", labelZh: "\u9A8C\u6536\u4E2D", labelEn: "Checking", blink: connected, badgeIcon: "none" };
    case "merging":
      return { className: "run", labelZh: "\u5408\u5E76\u4E2D", labelEn: "Merging", blink: connected, badgeIcon: "none" };
    case "waiting_quota":
      return { className: "wait", labelZh: "\u7B49\u989D\u5EA6\u6062\u590D", labelEn: "Waiting quota", blink: false, badgeIcon: "hourglass" };
    case "waiting_human":
      return { className: "human", labelZh: "\u7B49\u4F60\u51B3\u5B9A", labelEn: "Needs you", blink: false, badgeIcon: "hand" };
    case "blocked":
      return { className: "idle", labelZh: "\u88AB\u4E0A\u6E38\u6321\u4F4F", labelEn: "Blocked", blink: false, badgeIcon: "broken-link" };
    case "succeeded":
      return { className: "done", labelZh: "\u5DF2\u5B8C\u6210", labelEn: "Done", blink: false, badgeIcon: "check" };
    case "failed":
      return { className: "fail", labelZh: "\u5931\u8D25", labelEn: "Failed", blink: false, badgeIcon: "cross" };
    case "skipped":
      return { className: "skip", labelZh: "\u5DF2\u8DF3\u8FC7", labelEn: "Skipped", blink: false, badgeIcon: "none" };
    case "cancelled":
      return { className: "skip", labelZh: "\u5DF2\u53D6\u6D88", labelEn: "Cancelled", blink: false, badgeIcon: "none" };
  }
}
function agentInitials(name) {
  const clean = name.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length === 0) return "AG";
  if (clean.length === 1) return clean + "1";
  if (clean.startsWith("CODEX")) return "CX";
  if (clean.startsWith("CLAUDE")) return "CC";
  if (clean.startsWith("DSH")) return "DS";
  if (clean.startsWith("GROK")) return "GK";
  if (clean.startsWith("AGY")) return "AG";
  if (clean.startsWith("QWEN")) return "QW";
  if (clean.startsWith("OPENCODE")) return "OC";
  if (clean.startsWith("GEMINI")) return "GM";
  return clean.slice(0, 2);
}
function threeQuestions(run) {
  const nodes = run.plan.nodes.map((n) => ({ plan: n, rt: run.nodes[n.id] }));
  const running = nodes.filter((x) => x.rt && (x.rt.status === "active" || x.rt.status === "verifying" || x.rt.status === "merging"));
  const waitingHuman = nodes.filter((x) => x.rt?.status === "waiting_human");
  const waitingQuota = nodes.filter((x) => x.rt?.status === "waiting_quota");
  const blocked = nodes.filter((x) => x.rt?.status === "blocked");
  let whatDoing = "\u6682\u672A\u5F00\u59CB\u6267\u884C";
  if (run.status === "awaiting_approval") {
    whatDoing = "\u5DF2\u751F\u6210\u65B9\u6848\uFF0C\u7B49\u5F85\u4F60\u5BA1\u6279";
  } else if (run.status === "completed") {
    whatDoing = "\u6240\u6709\u6B65\u9AA4\u5DF2\u5B8C\u6210\u5E76\u6838\u9A8C\u901A\u8FC7";
  } else if (run.status === "awaiting_acceptance") {
    whatDoing = "\u5DF2\u901A\u8FC7\u6700\u7EC8\u68C0\u67E5\uFF0C\u7B49\u5F85\u4F60\u603B\u9A8C\u6536";
  } else if (run.status === "paused") {
    whatDoing = "\u5DF2\u6682\u505C\u5168\u90E8\u6267\u884C";
  } else if (running.length > 0) {
    const names = running.slice(0, 2).map((x) => x.plan.title);
    whatDoing = running.length > 2 ? `${names.join("\u3001")} \u7B49 ${running.length} \u6B65` : names.join("\u3001");
  }
  let whereStuck = "\u6CA1\u6709\u5361\u4F4F";
  if (waitingHuman.length > 0) {
    whereStuck = `${waitingHuman[0].plan.title}\uFF08\u7B49\u4F60\u51B3\u5B9A\uFF09`;
  } else if (waitingQuota.length > 0) {
    const until = waitingQuota[0].rt?.quotaWaitUntil;
    whereStuck = until ? `\u7B49\u5F85\u989D\u5EA6\u6062\u590D\uFF08\u6700\u665A ${until.slice(11, 16)}\uFF09` : "\u7B49\u5F85\u989D\u5EA6\u6062\u590D";
  } else if (blocked.length > 0) {
    whereStuck = `${blocked.length} \u6B65\u88AB\u4E0A\u6E38\u5931\u8D25\u6321\u4F4F`;
  }
  let needMe = "\u4E0D\u7528";
  if (run.status === "awaiting_approval") {
    needMe = "\u9700\u8981\uFF0C\u8BF7\u5BA1\u6838\u5E76\u6279\u51C6\u65B9\u6848";
  } else if (run.status === "awaiting_acceptance") {
    needMe = "\u9700\u8981\uFF0C\u8BF7\u786E\u8BA4\u6700\u7EC8\u6210\u679C";
  } else if (waitingHuman.length > 0) {
    needMe = `\u9700\u8981\uFF0C\u53BB\u5904\u7406\uFF08${waitingHuman.length} \u9879\uFF09`;
  } else {
    const nextHuman = nodes.find((x) => x.plan.humanGate && x.rt?.status !== "succeeded");
    if (nextHuman) needMe = `\u7A0D\u540E\u5230\u300C${nextHuman.plan.title}\u300D\u65F6\u9700\u786E\u8BA4`;
  }
  return { whatDoing, whereStuck, needMe };
}

// src/client/store.ts
var snapshot = {
  runs: [],
  selectedRunId: null,
  connected: false,
  lastUpdatedAt: null,
  transcripts: {}
};
var listeners = /* @__PURE__ */ new Set();
var activeAbort = null;
var subscriberCount = 0;
function publish(next) {
  snapshot = { ...snapshot, ...next };
  for (const l of listeners) l();
}
function getCollabSnapshot() {
  return snapshot;
}
function selectRun(runId) {
  publish({ selectedRunId: runId });
}
function upsertRun(run) {
  const idx = snapshot.runs.findIndex((r) => r.runId === run.runId);
  const runs = idx === -1 ? [run, ...snapshot.runs] : snapshot.runs.map((r, i) => i === idx ? run : r);
  publish({
    runs,
    selectedRunId: snapshot.selectedRunId ?? run.runId,
    lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function fetchInitialSnapshot(signal) {
  const res = await fetch("/api/dsh-collab/state", { cache: "no-store", signal });
  if (!res.ok) return;
  const data = await res.json();
  if (Array.isArray(data.runs)) {
    publish({
      runs: data.runs,
      selectedRunId: snapshot.selectedRunId ?? data.runs[0]?.runId ?? null,
      lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
}
async function startStreamLoop() {
  if (activeAbort) return;
  const controller = new AbortController();
  activeAbort = controller;
  while (!controller.signal.aborted) {
    try {
      await fetchInitialSnapshot(controller.signal);
      const maxSeq = snapshot.runs.reduce((m, r) => Math.max(m, r.lastSeq), 0);
      const res = await fetch(`/api/dsh-collab/stream?sinceSeq=${maxSeq}`, {
        cache: "no-store",
        signal: controller.signal
      });
      if (!res.ok || !res.body) throw new Error("stream unavailable");
      publish({ connected: true });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let currentEvent = "message";
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const payload = JSON.parse(line.slice(5).trim());
            if (currentEvent === "snapshot") {
              if (Array.isArray(payload.runs)) {
                publish({ runs: payload.runs, lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString() });
              } else if (payload.run) {
                upsertRun(payload.run);
              }
            } else if (currentEvent === "run") {
              const data = payload.data;
              if (data?.state) upsertRun(data.state);
            } else if (currentEvent === "transcript") {
              const attemptId = String(payload.attemptId ?? "");
              const item = payload.data;
              if (attemptId && item) {
                const prev = snapshot.transcripts[attemptId] ?? [];
                if (!prev.some((x) => x.offset === item.offset)) {
                  publish({
                    transcripts: { ...snapshot.transcripts, [attemptId]: [...prev, item] }
                  });
                }
              }
            }
          }
        }
      }
    } catch {
      if (controller.signal.aborted) break;
      publish({ connected: false });
      await new Promise((r) => setTimeout(r, 2e3));
    }
  }
}
function subscribeCollabStore(listener) {
  listeners.add(listener);
  subscriberCount += 1;
  if (subscriberCount === 1) {
    void startStreamLoop();
  }
  return () => {
    listeners.delete(listener);
    subscriberCount -= 1;
    if (subscriberCount <= 0 && activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
  };
}
async function approveRunAction(input) {
  const res = await fetch("/api/dsh-collab/approve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  const body = await res.json();
  if (res.ok && body.run) {
    upsertRun(body.run);
    return { ok: true };
  }
  return { ok: false, error: body.error ?? "Approve failed" };
}

// src/client/components/ChatRunCard.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function ChatRunCard(props) {
  const snap = (0, import_react.useSyncExternalStore)(subscribeCollabStore, getCollabSnapshot);
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [err, setErr] = (0, import_react.useState)(null);
  const runId = props.node?.data?.runId ?? props.node?.id;
  const run = snap.runs.find((r) => r.runId === runId);
  if (!run) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-collab-root", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: props.t("run.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: props.t("empty.desc") })
    ] }) });
  }
  const q = threeQuestions(run);
  const planHash = run.planHash ?? computePlanFreezeHash(run.plan);
  const awaiting = run.status === "awaiting_approval" && !run.approvedByUser;
  const handleApprove = async () => {
    setBusy(true);
    setErr(null);
    const res = await approveRunAction({
      runId: run.runId,
      planHash,
      expectedRevision: run.revision
    });
    setBusy(false);
    if (!res.ok) setErr(res.error ?? "Error");
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-collab-root", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-collab-card", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: run.plan.goal }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: awaiting ? props.t("card.awaitingApproval") : props.t("card.approved") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { fontSize: 12, opacity: 0.85 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        props.t("q.doing"),
        "\uFF1A",
        q.whatDoing
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        props.t("q.stuck"),
        "\uFF1A",
        q.whereStuck
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        props.t("q.needMe"),
        "\uFF1A",
        q.needMe
      ] })
    ] }),
    err && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { fontSize: 12 }, children: err }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8 }, children: [
      awaiting && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dsh-collab-btn-primary", disabled: busy, onClick: handleApprove, children: props.t("card.approveBtn") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          type: "button",
          className: "dsh-collab-btn-ghost",
          onClick: () => {
            selectRun(run.runId);
            props.openWorkbench(run.runId);
          },
          children: props.t("card.openFlow")
        }
      )
    ] })
  ] }) });
}

// src/client/components/CollabWorkbench.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
function CollabWorkbench(props) {
  const snap = (0, import_react2.useSyncExternalStore)(subscribeCollabStore, getCollabSnapshot);
  const [selectedNodeId, setSelectedNodeId] = (0, import_react2.useState)(null);
  const [busy, setBusy] = (0, import_react2.useState)(false);
  const tabInfo = props.useTabInfo?.();
  const paramRunId = typeof tabInfo?.tab?.navigation?.params?.runId === "string" ? tabInfo.tab.navigation.params.runId : null;
  const activeRunId = paramRunId ?? snap.selectedRunId ?? snap.runs[0]?.runId ?? null;
  const run = snap.runs.find((r) => r.runId === activeRunId) ?? null;
  if (!run) {
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dsh-collab-root", style: { padding: 16 }, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: props.t("empty.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: { margin: 0 }, children: props.t("empty.desc") })
    ] }) });
  }
  const q = threeQuestions(run);
  const cols = layoutBatchColumns(run.plan.nodes);
  const activeNode = run.plan.nodes.find((n) => n.id === selectedNodeId) ?? run.plan.nodes[0];
  const activeNodeRt = run.nodes[activeNode.id];
  const activeAttemptId = activeNodeRt?.activeAttemptId ?? activeNodeRt?.attemptIds.at(-1);
  const transcript = activeAttemptId ? snap.transcripts[activeAttemptId] ?? [] : [];
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-root", style: { padding: 12, gap: 12 }, children: [
    !snap.connected && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dsh-collab-card", role: "status", children: props.t("status.disconnected") }),
    snap.runs.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: snap.runs.map((r) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      "button",
      {
        type: "button",
        className: r.runId === run.runId ? "dsh-collab-btn-primary" : "dsh-collab-btn-ghost",
        onClick: () => selectRun(r.runId),
        children: r.runId
      },
      r.runId
    )) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: run.plan.goal }),
        run.status === "awaiting_approval" && !run.approvedByUser && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-collab-btn-primary",
            disabled: busy,
            onClick: async () => {
              setBusy(true);
              await approveRunAction({
                runId: run.runId,
                planHash: run.planHash ?? computePlanFreezeHash(run.plan),
                expectedRevision: run.revision
              });
              setBusy(false);
            },
            children: props.t("card.approveBtn")
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, fontSize: 12 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: props.t("q.doing") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { children: q.whatDoing })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: props.t("q.stuck") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { children: q.whereStuck })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: props.t("q.needMe") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { children: q.needMe })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", gap: 12, overflowX: "auto", flex: 1, minHeight: 0 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { display: "flex", gap: 12, alignItems: "flex-start", flex: 1 }, children: cols.map((col) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { minWidth: 200, display: "flex", flexDirection: "column", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { fontSize: 12, opacity: 0.75 }, children: [
          "\u7B2C ",
          col.columnIndex + 1,
          " \u6279",
          col.nodeIds.length > 1 ? ` \xB7 ${col.nodeIds.length} \u6B65\u540C\u65F6\u8DD1` : ""
        ] }),
        col.nodeIds.map((nid) => {
          const pNode = run.plan.nodes.find((n) => n.id === nid);
          const rt = run.nodes[nid];
          const tKey = typeKeyOf(pNode);
          const vis = nodeVisual(rt.status, snap.connected);
          return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
            "button",
            {
              type: "button",
              "aria-pressed": activeNode.id === nid,
              className: `dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? " blink" : ""}`,
              onClick: () => setSelectedNodeId(nid),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", fontSize: 11 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: typeLabelZh(pNode) }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: vis.labelZh })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { fontWeight: 600, fontSize: 13 }, children: pNode.title }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginTop: 4 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dsh-collab-badge", children: agentInitials(rt.assignment.agent) }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                    rt.assignment.agent,
                    " \xB7 ",
                    rt.assignment.model
                  ] })
                ] })
              ]
            },
            nid
          );
        })
      ] }, col.columnIndex)) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-card", style: { width: 320, flexShrink: 0, overflowY: "auto" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: activeNode.title }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { fontSize: 12 }, children: activeNode.brief }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { fontSize: 12, opacity: 0.8 }, children: [
          "\u6267\u884C\u65E5\u5FD7\uFF08",
          transcript.length,
          " \u6761\uFF09"
        ] }),
        transcript.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { fontSize: 12, borderTop: "1px solid var(--border)", paddingTop: 4 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("code", { children: [
            "[",
            item.kind,
            "]"
          ] }),
          " ",
          item.text
        ] }, item.offset))
      ] })
    ] })
  ] });
}

// src/client/locales.ts
var COLLAB_LOCALE_NS = "dsh-collab";
var zh = {
  "run.title": "\u591A\u667A\u80FD\u4F53\u534F\u4F5C",
  "run.open": "\u6253\u5F00\u534F\u4F5C\u5DE5\u4F5C\u53F0",
  "run.headerAction": "\u6267\u884C\u6D41\u7A0B",
  "stage.compose": "\u2460 \u8BF4\u9700\u6C42",
  "stage.review": "\u2461 \u5BA1\u65B9\u6848",
  "stage.run": "\u2462 \u770B\u6267\u884C",
  "stage.inbox": "\u5F85\u6211\u5904\u7406",
  "stage.agents": "\u6A21\u578B\u4E0E\u699C\u5355",
  "stage.settings": "\u8BBE\u7F6E",
  "card.awaitingApproval": "\u7B49\u4F60\u6279\u51C6",
  "card.approved": "\u5DF2\u6279\u51C6\u6267\u884C",
  "card.approveBtn": "\u6279\u51C6\u5E76\u5F00\u59CB",
  "card.openFlow": "\u67E5\u770B\u6267\u884C\u6D41\u7A0B",
  "q.doing": "\u73B0\u5728\u5728\u505A\u4EC0\u4E48",
  "q.stuck": "\u5361\u5728\u54EA",
  "q.needMe": "\u9700\u8981\u6211\u5417",
  "status.disconnected": "\u5B9E\u65F6\u8FDE\u63A5\u5DF2\u65AD\u5F00\uFF0C\u6B63\u5728\u91CD\u8FDE\uFF08\u52A8\u6548\u5DF2\u6682\u505C\uFF09",
  "empty.title": "\u8FD8\u6CA1\u6709\u534F\u4F5C\u8FD0\u884C",
  "empty.desc": "\u5728\u5BF9\u8BDD\u4E2D\u8F93\u5165 /collab \u4F60\u7684\u4EFB\u52A1\u76EE\u6807\uFF0C\u6216\u5728\u4E0B\u65B9\u53D1\u8D77\u65B0\u534F\u4F5C\u3002"
};
var en = {
  "run.title": "Collaboration",
  "run.open": "Open Workbench",
  "run.headerAction": "Flow",
  "stage.compose": "1. Compose",
  "stage.review": "2. Review Plan",
  "stage.run": "3. Live Run",
  "stage.inbox": "Needs You",
  "stage.agents": "Models & Ranks",
  "stage.settings": "Settings",
  "card.awaitingApproval": "Awaiting approval",
  "card.approved": "Approved & running",
  "card.approveBtn": "Approve & Run",
  "card.openFlow": "View Flow",
  "q.doing": "Doing now",
  "q.stuck": "Blocked on",
  "q.needMe": "Need you",
  "status.disconnected": "Live stream disconnected \u2014 reconnecting (animations paused)",
  "empty.title": "No collaboration runs yet",
  "empty.desc": "Type /collab <goal> in chat to draft a multi-step execution plan."
};

// src/client/index.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var COLLAB_TAB_ID = "dsh-collab/run-panel";
var COLLAB_TAB_KIND = "dsh-collab-run";
var inject = ["uiConversation", "slots", "locale"];
var collabRunCardDefinition = {
  kind: "dsh-collab-run",
  target: "chat",
  match(event) {
    if (event.type === "tool/call" && event.data?.name === "collab_propose_plan") {
      return { id: String(event.data.callId), role: "start" };
    }
    if (event.type === "tool/result" && event.data?.message?.source?.kind === "tool") {
      return { id: String(event.data.message.source.callId), role: "update" };
    }
    return null;
  },
  start(_ctx, match) {
    return {
      runId: void 0,
      arguments: match.event?.data?.arguments
    };
  },
  update(context, match) {
    if (match.event?.type === "tool/result") {
      const txt = match.event.data?.message?.content?.find((c) => c.type === "text")?.text;
      if (txt) {
        try {
          const parsed = JSON.parse(txt);
          if (parsed.runId) return { ...context.state, runId: parsed.runId };
        } catch {
        }
      }
    }
    return context.state;
  },
  buildViewNode(context) {
    if (!context.start) return null;
    return {
      key: context.key,
      kind: "dsh-collab-run",
      id: context.id,
      target: "chat",
      anchorSeq: context.start.event.seq,
      location: context.start.location,
      visibility: "visible",
      data: context.state
    };
  }
};
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(COLLAB_LOCALE_NS, { zh, en }), "dsh-collab: locale");
  let sidebarRightRef;
  const openWorkbench = (runId) => {
    sidebarRightRef?.openTab(COLLAB_TAB_KIND, runId ? { params: { runId } } : void 0);
  };
  ctx.uiConversation?.events.register(collabRunCardDefinition);
  ctx.slots.inject(
    "conversation.chat.node",
    () => ctx.slots.register(
      {
        name: "conversation.chat.node",
        key: "dsh-collab-run",
        locale: COLLAB_LOCALE_NS,
        inject: () => ({ openWorkbench })
      },
      ChatRunCard
    )
  );
  ctx.inject(["sidebarRight", "sidebarRightTabs"], (native) => {
    sidebarRightRef = native.sidebarRight;
    const t = native.locale.bind(COLLAB_LOCALE_NS);
    native.effect(() => {
      if (!native.sidebarRightTabs) return;
      return native.sidebarRightTabs.register({
        id: COLLAB_TAB_ID,
        kind: COLLAB_TAB_KIND,
        keepMounted: true,
        title: () => t("run.title"),
        guide: [
          {
            id: "collab-runs",
            order: 40,
            title: () => t("run.open")
          }
        ]
      });
    }, "dsh-collab: sidebarRightTabs");
    native.slots.inject(
      "conversation.session.header.actions",
      () => native.slots.register(
        {
          name: "conversation.session.header.actions",
          id: "dsh-collab-header-entry",
          order: 45,
          locale: COLLAB_LOCALE_NS,
          inject: () => ({ openWorkbench })
        },
        ({ openWorkbench: open }) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "dsh-collab-btn-ghost", onClick: () => open(), children: t("run.headerAction") })
      )
    );
    native.slots.inject("sidebar.right.pane.tab", () => {
      const dispose = native.slots.register(
        {
          name: "sidebar.right.pane.tab",
          key: COLLAB_TAB_ID,
          locale: COLLAB_LOCALE_NS
        },
        CollabWorkbench
      );
      return () => {
        sidebarRightRef = void 0;
        dispose();
      };
    });
  });
}

    })();
    return module.exports;
  }
});
