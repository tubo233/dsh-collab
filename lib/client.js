window.__ModuleLoader__.load({
  id: "@tubo233/dsh-collab",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    if (typeof document !== "undefined" && document.querySelector('style[data-plugin="@tubo233/dsh-collab"]') === null) {
      var styleTag = document.createElement("style");
      styleTag.dataset.plugin = "@tubo233/dsh-collab";
      styleTag.textContent = ".dsh-collab-root {\n  --bg: var(--dsw-alias-bg-base, oklch(0.982 0.002 255));\n  --surface: var(--dsw-alias-bg-layer-1, oklch(1 0 0));\n  --sunken: var(--dsw-alias-bg-layer-2, oklch(0.965 0.003 255));\n  --hover: oklch(0.948 0.004 255);\n  --border: var(--dsw-alias-border-subtle, oklch(0.912 0.004 255));\n  --border-strong: oklch(0.84 0.006 255);\n  --text: var(--dsw-alias-label-primary, oklch(0.23 0.012 260));\n  --text-2: var(--dsw-alias-label-secondary, oklch(0.44 0.013 260));\n  --text-3: var(--dsw-alias-label-tertiary, oklch(0.52 0.012 260));\n  --ink: oklch(0.23 0.012 260);\n  --on-ink: oklch(0.985 0 0);\n  --accent: var(--dsw-alias-accent-primary, oklch(0.54 0.16 256));\n  --accent-soft: oklch(0.955 0.025 256);\n  --quota: oklch(0.5 0.05 235);\n  --quota-bg: oklch(0.955 0.012 235);\n  --human: oklch(0.5 0.11 62);\n  --human-bg: oklch(0.968 0.038 82);\n  --ok: oklch(0.5 0.12 152);\n  --ok-bg: oklch(0.962 0.03 152);\n  --fail: oklch(0.53 0.19 27);\n  --fail-bg: oklch(0.962 0.022 27);\n  --idle: oklch(0.56 0.01 260);\n\n  --ty-plan: oklch(0.52 0.16 340);\n  --ty-plan-bg: oklch(0.958 0.025 340);\n  --ty-plan-fg: oklch(0.47 0.15 340);\n\n  --ty-impl: oklch(0.52 0.16 258);\n  --ty-impl-bg: oklch(0.958 0.025 258);\n  --ty-impl-fg: oklch(0.47 0.15 258);\n\n  --ty-test: oklch(0.5 0.12 150);\n  --ty-test-bg: oklch(0.958 0.03 150);\n  --ty-test-fg: oklch(0.44 0.11 150);\n\n  --ty-review: oklch(0.5 0.17 292);\n  --ty-review-bg: oklch(0.958 0.028 292);\n  --ty-review-fg: oklch(0.46 0.16 292);\n\n  --ty-docs: oklch(0.5 0.09 205);\n  --ty-docs-bg: oklch(0.958 0.025 205);\n  --ty-docs-fg: oklch(0.44 0.08 205);\n\n  --ty-check: oklch(0.48 0.012 260);\n  --ty-check-bg: oklch(0.955 0.004 260);\n  --ty-check-fg: oklch(0.42 0.012 260);\n\n  --ty-human: oklch(0.5 0.11 62);\n  --ty-human-bg: oklch(0.968 0.038 82);\n  --ty-human-fg: oklch(0.45 0.1 62);\n\n  color: var(--text);\n  font-size: 14px;\n  line-height: 1.6;\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  box-sizing: border-box;\n}\n\n@media (prefers-color-scheme: dark) {\n  .dsh-collab-root {\n    --bg: var(--dsw-alias-bg-base, oklch(0.165 0.006 260));\n    --surface: var(--dsw-alias-bg-layer-1, oklch(0.2 0.007 260));\n    --sunken: var(--dsw-alias-bg-layer-2, oklch(0.18 0.006 260));\n    --hover: oklch(0.24 0.008 260);\n    --border: var(--dsw-alias-border-subtle, oklch(0.28 0.008 260));\n    --border-strong: oklch(0.37 0.01 260);\n    --text: var(--dsw-alias-label-primary, oklch(0.94 0.004 260));\n    --text-2: var(--dsw-alias-label-secondary, oklch(0.77 0.01 260));\n    --text-3: var(--dsw-alias-label-tertiary, oklch(0.68 0.01 260));\n    --ink: oklch(0.94 0.004 260);\n    --on-ink: oklch(0.18 0.006 260);\n    --accent-soft: oklch(0.27 0.05 256);\n    --ty-plan-bg: oklch(0.27 0.05 340);\n    --ty-plan-fg: oklch(0.83 0.09 340);\n    --ty-impl-bg: oklch(0.27 0.05 258);\n    --ty-impl-fg: oklch(0.83 0.09 258);\n    --ty-test-bg: oklch(0.27 0.045 150);\n    --ty-test-fg: oklch(0.83 0.09 150);\n    --ty-review-bg: oklch(0.27 0.05 292);\n    --ty-review-fg: oklch(0.83 0.09 292);\n    --ty-docs-bg: oklch(0.27 0.04 205);\n    --ty-docs-fg: oklch(0.83 0.07 205);\n    --ty-check-bg: oklch(0.26 0.006 260);\n    --ty-check-fg: oklch(0.82 0.01 260);\n    --ty-human-bg: oklch(0.27 0.045 75);\n    --ty-human-fg: oklch(0.85 0.1 78);\n  }\n}\n\n.ty-plan { --tc: var(--ty-plan); --tc-bg: var(--ty-plan-bg); --tc-fg: var(--ty-plan-fg); }\n.ty-impl { --tc: var(--ty-impl); --tc-bg: var(--ty-impl-bg); --tc-fg: var(--ty-impl-fg); }\n.ty-test { --tc: var(--ty-test); --tc-bg: var(--ty-test-bg); --tc-fg: var(--ty-test-fg); }\n.ty-review { --tc: var(--ty-review); --tc-bg: var(--ty-review-bg); --tc-fg: var(--ty-review-fg); }\n.ty-docs { --tc: var(--ty-docs); --tc-bg: var(--ty-docs-bg); --tc-fg: var(--ty-docs-fg); }\n.ty-check { --tc: var(--ty-check); --tc-bg: var(--ty-check-bg); --tc-fg: var(--ty-check-fg); }\n.ty-human { --tc: var(--ty-human); --tc-bg: var(--ty-human-bg); --tc-fg: var(--ty-human-fg); }\n\n.dsh-collab-card {\n  border: 1px solid var(--border);\n  border-radius: 10px;\n  background: var(--surface);\n  padding: 12px 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.dsh-collab-btn-primary {\n  background: var(--ink);\n  color: var(--on-ink);\n  border: none;\n  border-radius: 6px;\n  padding: 6px 12px;\n  font-size: 13px;\n  font-weight: 500;\n  cursor: pointer;\n}\n\n.dsh-collab-btn-primary:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n\n.dsh-collab-btn-ghost {\n  background: transparent;\n  color: var(--text);\n  border: 1px solid var(--border-strong);\n  border-radius: 6px;\n  padding: 6px 12px;\n  font-size: 13px;\n  cursor: pointer;\n}\n\n.dsh-collab-node {\n  border-radius: 10px;\n  background: var(--surface);\n  border: 1.5px dashed var(--border-strong);\n  padding: 8px 10px;\n  text-align: left;\n  cursor: pointer;\n}\n\n.dsh-collab-node.run {\n  border: 2px solid var(--tc);\n}\n\n.dsh-collab-node.blink {\n  animation: dshCollabBlink 1.4s ease-in-out infinite;\n}\n\n.dsh-collab-node.done {\n  border: 1.5px solid var(--tc);\n  background: var(--tc-bg);\n}\n\n.dsh-collab-node.fail {\n  border: 2px solid var(--fail);\n}\n\n.dsh-collab-node.human {\n  border: 2px solid var(--human);\n}\n\n@keyframes dshCollabBlink {\n  0%, 100% { box-shadow: 0 0 0 0 transparent; }\n  50% { box-shadow: 0 0 0 5px color-mix(in oklch, var(--tc) 28%, transparent); }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .dsh-collab-node.blink {\n    animation: none;\n    box-shadow: 0 0 0 3px color-mix(in oklch, var(--tc) 28%, transparent);\n  }\n}\n\n.dsh-collab-badge {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 20px;\n  height: 20px;\n  border-radius: 6px;\n  border: 1px solid var(--border-strong);\n  background: var(--surface);\n  color: var(--text);\n  font-size: 10px;\n  font-weight: 600;\n}\n\n.dsh-collab-drawer {\n  width: 400px;\n  max-width: 100%;\n  flex-shrink: 0;\n  border: 1px solid var(--border);\n  border-radius: 10px;\n  background: var(--surface);\n  padding: 12px 14px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  overflow-y: auto;\n}\n\n.dsh-collab-tabs {\n  display: flex;\n  gap: 4px;\n  border-bottom: 1px solid var(--border);\n  padding-bottom: 6px;\n  flex-wrap: wrap;\n}\n\n.dsh-collab-tab {\n  background: transparent;\n  color: var(--text-2);\n  border: none;\n  border-radius: 6px;\n  padding: 4px 10px;\n  font-size: 12px;\n  cursor: pointer;\n}\n\n.dsh-collab-tab.active {\n  background: var(--accent-soft);\n  color: var(--accent);\n  font-weight: 600;\n}\n\n.dsh-collab-cmd {\n  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;\n  font-size: 12px;\n  background: var(--sunken);\n  border: 1px solid var(--border);\n  border-radius: 6px;\n  padding: 6px 8px;\n  white-space: pre-wrap;\n  word-break: break-all;\n}\n\n.dsh-collab-input {\n  width: 100%;\n  box-sizing: border-box;\n  border: 1px solid var(--border-strong);\n  border-radius: 6px;\n  background: var(--surface);\n  color: var(--text);\n  padding: 6px 8px;\n  font-size: 13px;\n}\n\n.dsh-collab-edge {\n  stroke: var(--border-strong);\n  stroke-width: 1.5;\n  fill: none;\n}\n\n.dsh-collab-edge.active {\n  stroke: var(--accent);\n  stroke-width: 2;\n}\n\n.dsh-collab-ticker {\n  background: var(--sunken);\n  border: 1px solid var(--border);\n  border-radius: 8px;\n  padding: 6px 10px;\n  font-size: 12px;\n  color: var(--text-2);\n}\n\n.dsh-collab-banner-human {\n  border: 1.5px solid var(--human);\n  background: var(--human-bg);\n  border-radius: 10px;\n  padding: 10px 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n";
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
  catalog: [],
  selectedRunId: null,
  connected: false,
  lastUpdatedAt: null,
  lastTicker: null,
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
function upsertRun(run, ticker) {
  const idx = snapshot.runs.findIndex((r) => r.runId === run.runId);
  const runs = idx === -1 ? [run, ...snapshot.runs] : snapshot.runs.map((r, i) => i === idx ? run : r);
  publish({
    runs,
    selectedRunId: snapshot.selectedRunId ?? run.runId,
    lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    ...ticker ? { lastTicker: ticker } : {}
  });
}
async function fetchInitialSnapshot(signal) {
  const res = await fetch("/api/dsh-collab/state", { cache: "no-store", signal });
  if (!res.ok) return;
  const data = await res.json();
  publish({
    runs: Array.isArray(data.runs) ? data.runs : snapshot.runs,
    catalog: Array.isArray(data.catalog) ? data.catalog : snapshot.catalog,
    selectedRunId: snapshot.selectedRunId ?? data.runs?.[0]?.runId ?? null,
    lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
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
                publish({
                  runs: payload.runs,
                  catalog: Array.isArray(payload.catalog) ? payload.catalog : snapshot.catalog,
                  lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString()
                });
              } else if (payload.run) {
                upsertRun(payload.run);
              }
            } else if (currentEvent === "run") {
              const data = payload.data;
              if (data?.type === "catalog.updated" && Array.isArray(data.catalog)) {
                publish({ catalog: data.catalog, lastTicker: "\u5DF2\u5237\u65B0\u53EF\u7528\u6A21\u578B\u4E0E\u5DE5\u5177\u76EE\u5F55" });
              } else if (data?.state) {
                upsertRun(data.state, data.type ? `\u72B6\u6001\u66F4\u65B0\uFF1A${data.type}` : void 0);
              }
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
async function postJsonAction(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const parsed = await res.json();
  if (res.ok && parsed.run) {
    upsertRun(parsed.run);
  }
  return { ok: Boolean(res.ok && parsed.ok), error: parsed.error, run: parsed.run };
}
function approveRunAction(input) {
  return postJsonAction("/api/dsh-collab/approve", input);
}
function swapAssignmentAction(input) {
  return postJsonAction("/api/dsh-collab/swap", input);
}
async function steerNodeAction(input) {
  const res = await fetch("/api/dsh-collab/steer", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  const body = await res.json();
  return { ok: Boolean(res.ok && body.ok), liveDelivered: body.liveDelivered, error: body.error };
}
function pauseRunAction(runId) {
  return postJsonAction("/api/dsh-collab/pause", { runId });
}
function resumeRunAction(runId) {
  return postJsonAction("/api/dsh-collab/resume", { runId });
}
function resolveHumanAction(input) {
  return postJsonAction("/api/dsh-collab/resolve-human", input);
}
async function importLeaderboardAction(rawJson) {
  const res = await fetch("/api/dsh-collab/import-leaderboard", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rawJson })
  });
  const body = await res.json();
  return { ok: Boolean(res.ok && body.ok), count: body.count, error: body.error };
}
async function importCcSwitchAction() {
  const res = await fetch("/api/dsh-collab/import-cc-switch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  });
  const body = await res.json();
  return { ok: Boolean(res.ok && body.ok), count: body.count, error: body.error };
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
var import_react5 = require("react");

// src/client/components/ComposePanel.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function ComposePanel(props) {
  const readyModels = props.catalog.filter((c) => c.credentialReady);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 12 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { style: { fontSize: 15 }, children: props.t("empty.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { style: { margin: 0, fontSize: 13, color: "var(--text-2)" }, children: props.t("empty.desc") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dsh-collab-cmd", children: "/collab \u91CD\u6784\u8BA4\u8BC1\u6A21\u5757\u5E76\u8865\u5145\u96C6\u6210\u6D4B\u8BD5" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("strong", { children: [
          "\u672C\u673A\u53EF\u7528\u6267\u884C\u6A21\u578B\uFF08",
          readyModels.length,
          " / ",
          props.catalog.length,
          "\uFF09"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { fontSize: 12, color: "var(--text-3)" }, children: "\u5185\u7F6E\u6A21\u578B\u4E0E\u5916\u90E8 CLI \u534F\u540C\u8C03\u5EA6" })
      ] }),
      props.catalog.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { fontSize: 12, color: "var(--text-3)" }, children: "\u6B63\u5728\u626B\u63CF\u672C\u673A\u5DE5\u5177\u4E0E\u5185\u7F6E\u6A21\u578B\u76EE\u5F55\u2026" }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: props.catalog.map((m) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "div",
        {
          style: {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 12,
            borderTop: "1px solid var(--border)",
            paddingTop: 6
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: m.displayName }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { marginLeft: 8, color: "var(--text-3)" }, children: [
                m.isDshNative ? "\u5185\u7F6E\u6A21\u578B" : "\u5916\u90E8 CLI",
                " \xB7 ",
                m.provider
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { color: m.credentialReady ? "var(--ok)" : "var(--text-3)" }, children: m.credentialReady ? "\u5C31\u7EEA" : "\u672A\u5C31\u7EEA" })
          ]
        },
        `${m.agent}:${m.provider}:${m.model}`
      )) })
    ] })
  ] });
}

// src/client/components/InboxPanel.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
function InboxPanel(props) {
  const waitingItems = props.runs.flatMap(
    (run) => Object.values(run.nodes).filter((n) => n.status === "waiting_human").map((n) => ({
      run,
      nodeState: n,
      planNode: run.plan.nodes.find((p) => p.id === n.nodeId)
    }))
  );
  const awaitingApprovalRuns = props.runs.filter((r) => r.status === "awaiting_approval" && !r.approvedByUser);
  const awaitingAcceptanceRuns = props.runs.filter((r) => r.status === "awaiting_acceptance");
  if (waitingItems.length === 0 && awaitingApprovalRuns.length === 0 && awaitingAcceptanceRuns.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: "\u5F85\u6211\u5904\u7406\uFF080\uFF09" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: "\u76EE\u524D\u6CA1\u6709\u9700\u8981\u4EBA\u5DE5\u5BA1\u6279\u3001\u4F1A\u8BCA\u6216\u9A8C\u6536\u7684\u534F\u4F5C\u4E8B\u9879\u3002" })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 10 }, children: [
    awaitingApprovalRuns.map((r) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-collab-banner-human", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("strong", { children: [
          "\u5F85\u6279\u51C6\u65B9\u6848\uFF1A",
          r.plan.goal
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-collab-btn-primary",
            onClick: () => selectRun(r.runId),
            children: "\u53BB\u5BA1\u65B9\u6848"
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { fontSize: 12 }, children: [
        r.runId,
        " \xB7 \u5171 ",
        r.plan.nodes.length,
        " \u4E2A\u6B65\u9AA4"
      ] })
    ] }, r.runId)),
    waitingItems.map(({ run, nodeState, planNode }) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-collab-banner-human", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("strong", { children: [
          "\u9700\u8981\u5904\u7406\uFF1A",
          planNode?.title ?? nodeState.nodeId
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-primary",
              onClick: () => resolveHumanAction({ runId: run.runId, nodeId: nodeState.nodeId, action: "retry" }),
              children: "\u7EE7\u7EED\u91CD\u8DD1"
            }
          ),
          props.onOpenStep && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-ghost",
              onClick: () => props.onOpenStep?.(run.runId, nodeState.nodeId),
              children: "\u67E5\u770B\u8BE6\u60C5"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 12 }, children: nodeState.waitingReason ?? "\u8BE5\u6B65\u9AA4\u5DF2\u6682\u505C\uFF0C\u7B49\u5F85\u4F60\u7684\u51B3\u7B56\u3002" })
    ] }, `${run.runId}:${nodeState.nodeId}`)),
    awaitingAcceptanceRuns.map((r) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-collab-card", style: { borderColor: "var(--ok)" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("strong", { children: [
        "\u5F85\u7EC8\u9A8C\u6536\uFF1A",
        r.plan.goal
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: [
        "\u96C6\u6210\u5206\u652F ",
        r.integrationBranch,
        " \u5DF2\u5B8C\u6210\u6240\u6709\u6B65\u9AA4\uFF0C\u8BF7\u5728\u4E3B\u5BF9\u8BDD\u4E2D\u67E5\u770B\u4E3B\u6301\u4EBA\u6C47\u603B\u62A5\u544A\u3002"
      ] })
    ] }, `acc:${r.runId}`))
  ] });
}

// src/client/components/PlanReviewPanel.tsx
var import_react2 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
function PlanReviewPanel(props) {
  const { run, catalog } = props;
  const [busy, setBusy] = (0, import_react2.useState)(false);
  const [errorMsg, setErrorMsg] = (0, import_react2.useState)(null);
  const cols = layoutBatchColumns(run.plan.nodes);
  const readyCatalog = catalog.filter((c) => c.credentialReady);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 12 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: [
            props.t("stage.review"),
            " \xB7 \u65B9\u6848\u7248\u672C v",
            run.revision
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { style: { fontSize: 15 }, children: run.plan.goal })
        ] }),
        !run.approvedByUser && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-collab-btn-primary",
            disabled: busy,
            onClick: async () => {
              setBusy(true);
              setErrorMsg(null);
              const res = await approveRunAction({
                runId: run.runId,
                planHash: run.planHash ?? computePlanFreezeHash(run.plan),
                expectedRevision: run.revision
              });
              if (!res.ok) setErrorMsg(res.error ?? "\u6279\u51C6\u5931\u8D25");
              setBusy(false);
            },
            children: busy ? "\u6B63\u5728\u542F\u52A8\u2026" : props.t("card.approveBtn")
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", gap: 12, fontSize: 12, color: "var(--text-2)", flexWrap: "wrap" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
          "\u989D\u5EA6\u7B56\u7565\uFF1A",
          run.plan.quotaPolicy.mode,
          "\uFF08\u4E0A\u9650 ",
          run.plan.quotaPolicy.minutes,
          " \u5206\u949F\uFF09"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
          "\u6BCF\u6B65\u6700\u591A\u5C1D\u8BD5\uFF1A",
          run.plan.budget.maxAttemptsPerNode,
          " \u6B21"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
          "\u82B1\u8D39\u4E0A\u9650\uFF1A",
          run.plan.budget.maxSpend === null ? "\u672A\u8BBE\u5B9A\uFF08\u7981\u81EA\u52A8\u5207\u6309\u91CF\u8BA1\u8D39\uFF09" : `$${run.plan.budget.maxSpend}`
        ] })
      ] }),
      run.softConstraintWarnings.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, color: "var(--human)" }, children: [
        "\u63D0\u793A\uFF1A",
        run.softConstraintWarnings.join("\uFF1B")
      ] }),
      errorMsg && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, color: "var(--fail)" }, children: errorMsg })
    ] }),
    run.plan.setup.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: "\u51C6\u5907\u4E0E\u73AF\u5883\u547D\u4EE4\uFF08\u9ED8\u8BA4\u5C55\u5F00\u4F9B\u5BA1\u67E5\uFF09" }),
      run.plan.setup.map((c, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-collab-cmd", children: [
        c.cmd,
        " ",
        c.args.join(" ")
      ] }, idx))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 10 }, children: cols.map((col) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: [
        "\u7B2C ",
        col.columnIndex + 1,
        " \u6279",
        col.nodeIds.length > 1 ? ` \xB7 ${col.nodeIds.length} \u6B65\u5E76\u884C` : ""
      ] }),
      col.nodeIds.map((nid) => {
        const pNode = run.plan.nodes.find((n) => n.id === nid);
        const rt = run.nodes[nid];
        const tKey = typeKeyOf(pNode);
        const scoreLabel = rt.assignment.why?.trim() ? rt.assignment.why : "\u6682\u65E0\u699C\u5355\u6570\u636E";
        return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            className: `dsh-collab-node ty-${tKey}`,
            style: { cursor: "default", marginTop: 4 },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontWeight: 600, fontSize: 13 }, children: [
                  "[",
                  typeLabelZh(pNode),
                  "] ",
                  pNode.title
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "dsh-collab-badge", children: agentInitials(rt.assignment.agent) }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                    rt.assignment.agent,
                    " \xB7 ",
                    rt.assignment.model
                  ] })
                ] })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)", marginTop: 4 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: "\u4E3A\u4EC0\u4E48\u9009\u5B83\uFF1A" }),
                rt.assignment.rationale,
                " \xB7 ",
                scoreLabel
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, marginTop: 4 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: "\u6539\u52A8\u8303\u56F4\uFF1A" }),
                pNode.writeScope.join(", ") || "**",
                "\uFF08",
                pNode.permission,
                "\uFF09"
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { marginTop: 6 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, fontWeight: 600 }, children: "\u9A8C\u6536\u68C0\u67E5\u547D\u4EE4\uFF08\u5B8C\u6574\u5C55\u793A\uFF09\uFF1A" }),
                pNode.acceptance.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, color: "var(--text-3)" }, children: "\u65E0\u989D\u5916\u547D\u4EE4\u9A8C\u6536" }) : pNode.acceptance.map((acc, aIdx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "dsh-collab-cmd", style: { marginTop: 4 }, children: acc.kind === "command" ? `${acc.cmd} ${acc.args.join(" ")}` : `\u72EC\u7ACB\u4EA4\u53C9\u5BA1\u67E5\uFF08\u6700\u591A ${acc.maxRounds} \u8F6E\uFF09` }, aIdx))
              ] }),
              readyCatalog.length > 0 && !rt.assignment.pinnedByUser && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { marginTop: 8, display: "flex", alignItems: "center", gap: 8 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 12, color: "var(--text-2)" }, children: "\u6362\u4E00\u4E2A\uFF1A" }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "select",
                  {
                    className: "dsh-collab-input",
                    style: { width: "auto", fontSize: 12 },
                    value: `${rt.assignment.agent}|${rt.assignment.provider}|${rt.assignment.model}`,
                    onChange: async (e) => {
                      const [agent, provider, model] = e.target.value.split("|");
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
                          effort: matched?.defaultEffort ?? null
                        },
                        reason: "\u7528\u6237\u5728\u65B9\u6848\u5BA1\u9605\u9875\u624B\u52A8\u5207\u6362"
                      });
                    },
                    children: [
                      !readyCatalog.some(
                        (c) => c.agent === rt.assignment.agent && c.provider === rt.assignment.provider && c.model === rt.assignment.model
                      ) && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("option", { value: `${rt.assignment.agent}|${rt.assignment.provider}|${rt.assignment.model}`, children: [
                        rt.assignment.agent,
                        " \xB7 ",
                        rt.assignment.model
                      ] }),
                      readyCatalog.map((c) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("option", { value: `${c.agent}|${c.provider}|${c.model}`, children: [
                        c.displayName,
                        " (",
                        c.agent,
                        ")"
                      ] }, `${c.agent}:${c.provider}:${c.model}`))
                    ]
                  }
                )
              ] })
            ]
          },
          nid
        );
      })
    ] }, col.columnIndex)) })
  ] });
}

// src/client/components/FlowCanvas.tsx
var import_react3 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
function FlowCanvas(props) {
  const { run, connected, selectedNodeId, onSelectNode } = props;
  const [viewMode, setViewMode] = (0, import_react3.useState)("flow");
  const cols = layoutBatchColumns(run.plan.nodes);
  const posMap = /* @__PURE__ */ new Map();
  for (const col of cols) {
    col.nodeIds.forEach((nid, rowIdx) => {
      posMap.set(nid, {
        col: col.columnIndex,
        row: rowIdx,
        x: col.columnIndex * 236,
        y: rowIdx * 108
      });
    });
  }
  const totalWidth = Math.max(240, cols.length * 236);
  const maxRows = Math.max(1, ...cols.map((c) => c.nodeIds.length));
  const totalHeight = Math.max(120, maxRows * 108);
  const handleKeyDown = (e) => {
    const cur = posMap.get(selectedNodeId);
    if (!cur) return;
    if (e.key === "ArrowRight") {
      const nextCol = cols.find((c) => c.columnIndex === cur.col + 1);
      if (nextCol?.nodeIds[0]) onSelectNode(nextCol.nodeIds[Math.min(cur.row, nextCol.nodeIds.length - 1)]);
    } else if (e.key === "ArrowLeft") {
      const prevCol = cols.find((c) => c.columnIndex === cur.col - 1);
      if (prevCol?.nodeIds[0]) onSelectNode(prevCol.nodeIds[Math.min(cur.row, prevCol.nodeIds.length - 1)]);
    } else if (e.key === "ArrowDown") {
      const col = cols.find((c) => c.columnIndex === cur.col);
      if (col && cur.row + 1 < col.nodeIds.length) onSelectNode(col.nodeIds[cur.row + 1]);
    } else if (e.key === "ArrowUp") {
      const col = cols.find((c) => c.columnIndex === cur.col);
      if (col && cur.row - 1 >= 0) onSelectNode(col.nodeIds[cur.row - 1]);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { style: { fontSize: 12, color: "var(--text-2)" }, children: "\u6309\u7BAD\u5934\u952E\u53EF\u5728\u6B65\u9AA4\u95F4\u5207\u6362\u9009\u4E2D" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
        "button",
        {
          type: "button",
          className: "dsh-collab-btn-ghost",
          style: { padding: "3px 8px", fontSize: 12 },
          onClick: () => setViewMode((v) => v === "flow" ? "list" : "flow"),
          children: viewMode === "flow" ? "\u5207\u6362\u5217\u8868\u89C6\u56FE" : "\u5207\u6362\u6D41\u7A0B\u89C6\u56FE"
        }
      )
    ] }),
    viewMode === "list" ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: run.plan.nodes.map((pNode) => {
      const rt = run.nodes[pNode.id];
      const vis = nodeVisual(rt.status, connected);
      const tKey = typeKeyOf(pNode);
      return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
        "button",
        {
          type: "button",
          "aria-pressed": selectedNodeId === pNode.id,
          className: `dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? " blink" : ""}`,
          onClick: () => onSelectNode(pNode.id),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", fontSize: 12 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: pNode.title }),
                " \xB7 ",
                typeLabelZh(pNode)
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: vis.labelZh })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: [
              rt.assignment.agent,
              " \xB7 ",
              rt.assignment.model,
              rt.lastSummary ? ` \u2014 ${rt.lastSummary}` : ""
            ] })
          ]
        },
        pNode.id
      );
    }) }) : /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
      "div",
      {
        style: { position: "relative", overflow: "auto", paddingBottom: 8 },
        onKeyDown: handleKeyDown,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "svg",
            {
              "aria-hidden": "true",
              width: totalWidth,
              height: totalHeight,
              style: { position: "absolute", top: 24, left: 0, pointerEvents: "none" },
              children: run.plan.nodes.flatMap((n) => {
                const targetPos = posMap.get(n.id);
                if (!targetPos) return [];
                const targetRt = run.nodes[n.id];
                const isHighlighted = targetRt?.status === "active" || selectedNodeId === n.id;
                return n.dependsOn.map((depId) => {
                  const srcPos = posMap.get(depId);
                  if (!srcPos) return null;
                  const x1 = srcPos.x + 206;
                  const y1 = srcPos.y + 42;
                  const x2 = targetPos.x;
                  const y2 = targetPos.y + 42;
                  const mx = (x1 + x2) / 2;
                  return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
                    "path",
                    {
                      d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`,
                      className: isHighlighted ? "dsh-collab-edge active" : "dsh-collab-edge"
                    },
                    `${depId}->${n.id}`
                  );
                });
              })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { display: "flex", gap: 30, alignItems: "flex-start", position: "relative" }, children: cols.map((col) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { width: 206, flexShrink: 0, display: "flex", flexDirection: "column", gap: 14 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { fontSize: 12, color: "var(--text-2)", height: 18 }, children: [
              "\u7B2C ",
              col.columnIndex + 1,
              " \u6279",
              col.nodeIds.length > 1 ? ` \xB7 ${col.nodeIds.length} \u6B65\u540C\u65F6\u8DD1` : ""
            ] }),
            col.nodeIds.map((nid) => {
              const pNode = run.plan.nodes.find((n) => n.id === nid);
              const rt = run.nodes[nid];
              const tKey = typeKeyOf(pNode);
              const vis = nodeVisual(rt.status, connected);
              const isSel = selectedNodeId === nid;
              return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
                "button",
                {
                  type: "button",
                  "aria-pressed": isSel,
                  className: `dsh-collab-node ty-${tKey} ${vis.className}${vis.blink ? " blink" : ""}`,
                  style: {
                    minHeight: 88,
                    outline: isSel ? "2px solid var(--accent)" : void 0
                  },
                  onClick: () => onSelectNode(nid),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-2)" }, children: [
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: typeLabelZh(pNode) }),
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: vis.labelZh })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { fontWeight: 600, fontSize: 13, marginTop: 2 }, children: pNode.title }),
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, marginTop: 6 }, children: [
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "dsh-collab-badge", children: agentInitials(rt.assignment.agent) }),
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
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
          ] }, col.columnIndex)) })
        ]
      }
    )
  ] });
}

// src/client/components/StepDrawer.tsx
var import_react4 = require("react");
var import_jsx_runtime6 = require("react/jsx-runtime");
function StepDrawer(props) {
  const { run, node, nodeState, catalog, transcript } = props;
  const [tab, setTab] = (0, import_react4.useState)("progress");
  const [steerInput, setSteerInput] = (0, import_react4.useState)("");
  const [guidanceInput, setGuidanceInput] = (0, import_react4.useState)("");
  const [feedbackMsg, setFeedbackMsg] = (0, import_react4.useState)(null);
  const attempt = nodeState.activeAttemptId ? run.attempts[nodeState.activeAttemptId] : nodeState.attemptIds.length > 0 ? run.attempts[nodeState.attemptIds[nodeState.attemptIds.length - 1]] : void 0;
  const readyCatalog = catalog.filter((c) => c.credentialReady);
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("aside", { className: "dsh-collab-drawer", "aria-label": `\u6B65\u9AA4\u8BE6\u60C5\uFF1A${node.title}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 11, color: "var(--text-3)" }, children: [
          typeLabelZh(node),
          " \xB7 \u7B2C ",
          nodeState.attemptsUsed,
          " \u6B21\u5C1D\u8BD5"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { style: { fontSize: 15 }, children: node.title })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 12, color: "var(--text-2)" }, children: [
        nodeState.assignment.agent,
        " \xB7 ",
        nodeState.assignment.model
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "dsh-collab-tabs", role: "tablist", children: [
      ["progress", "\u8FDB\u5C55"],
      ["changes", "\u6539\u52A8\u4E0E\u6821\u9A8C"],
      ["relay", "\u6307\u4EE4\u4E0E\u63A5\u529B"],
      ["troubleshoot", "\u5207\u6362\u4E0E\u6392\u969C"]
    ].map(([key, label]) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
      "button",
      {
        type: "button",
        role: "tab",
        "aria-selected": tab === key,
        className: tab === key ? "dsh-collab-tab active" : "dsh-collab-tab",
        onClick: () => setTab(key),
        children: label
      },
      key
    )) }),
    tab === "progress" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--text-2)" }, children: node.brief }),
      nodeState.waitingReason && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "dsh-collab-banner-human", style: { fontSize: 12 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u5F53\u524D\u6682\u505C\u539F\u56E0\uFF1A" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: nodeState.waitingReason })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 12, fontWeight: 600 }, children: [
        "\u5B9E\u65F6\u8F93\u51FA\u6D41\uFF08",
        transcript.length,
        " \u6761\uFF09"
      ] }),
      transcript.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--text-3)" }, children: "\u6682\u65E0\u6267\u884C\u65E5\u5FD7\u8F93\u51FA" }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 4, maxHeight: 280, overflowY: "auto" }, children: transcript.map((item) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 12, borderTop: "1px solid var(--border)", paddingTop: 4 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("code", { children: [
          "[",
          item.kind,
          "]"
        ] }),
        " ",
        item.text
      ] }, item.offset)) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", gap: 6, marginTop: 6 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "input",
          {
            type: "text",
            className: "dsh-collab-input",
            placeholder: "\u5411\u5F53\u524D\u6B65\u9AA4\u53D1\u9001\u7EA0\u504F\u8865\u5145\u2026",
            value: steerInput,
            onChange: (e) => setSteerInput(e.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-collab-btn-primary",
            disabled: !steerInput.trim(),
            onClick: async () => {
              const res = await steerNodeAction({ runId: run.runId, nodeId: node.id, text: steerInput.trim() });
              setFeedbackMsg(
                res.ok ? res.liveDelivered ? "\u5DF2\u5B9E\u65F6\u9001\u8FBE\u6B63\u5728\u6267\u884C\u7684\u4F1A\u8BDD" : "\u5DF2\u52A0\u5165\u63A5\u529B\u961F\u5217\uFF0C\u5C06\u5728\u4E0B\u6B21\u542F\u52A8\u65F6\u751F\u6548" : res.error ?? "\u53D1\u9001\u5931\u8D25"
              );
              if (res.ok) setSteerInput("");
            },
            children: "\u7EA0\u504F"
          }
        )
      ] }),
      feedbackMsg && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--accent)" }, children: feedbackMsg })
    ] }),
    tab === "changes" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u5199\u5165\u6743\u9650\uFF1A" }),
        node.permission,
        "\uFF08\u8303\u56F4\uFF1A",
        node.writeScope.join(", ") || "**",
        "\uFF09"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u5019\u9009\u63D0\u4EA4\uFF1A" }),
        nodeState.candidateCommitOid ? nodeState.candidateCommitOid.slice(0, 12) : "\u6682\u65E0"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u96C6\u6210\u5206\u652F\uFF1A" }),
        run.integrationBranch
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u9A8C\u6536\u547D\u4EE4\uFF08\u5B8C\u6574\u5C55\u793A\uFF09\uFF1A" }) }),
      node.acceptance.map((acc, idx) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "dsh-collab-cmd", children: acc.kind === "command" ? `${acc.cmd} ${acc.args.join(" ")}` : `\u72EC\u7ACB\u4EA4\u53C9\u5BA1\u67E5\uFF08\u6700\u591A ${acc.maxRounds} \u8F6E\uFF0C\u5DF2\u7528 ${nodeState.reviewRoundsUsed} \u8F6E\uFF09` }, idx)),
      attempt?.verificationResults && attempt.verificationResults.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u6700\u8FD1\u6821\u9A8C\u7ED3\u679C\uFF1A" }),
        attempt.verificationResults.map((v, i) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { color: v.passed ? "var(--ok)" : "var(--fail)" }, children: [
          "[",
          v.passed ? "\u901A\u8FC7" : "\u5931\u8D25",
          "] ",
          v.summary
        ] }, i))
      ] })
    ] }),
    tab === "relay" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, fontSize: 12 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u6B65\u9AA4\u4EFB\u52A1\u6307\u4EE4\uFF1A" }) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "dsh-collab-cmd", children: node.brief }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u63A5\u529B\u4EA4\u63A5\u8BB0\u5F55\uFF1A" }) }),
      (nodeState.pendingHandoffNotes?.length ?? 0) === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { color: "var(--text-3)" }, children: "\u5C1A\u65E0\u8DE8\u5C1D\u8BD5\u63A5\u529B\u8BB0\u5F55" }) : nodeState.pendingHandoffNotes.map((note, idx) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "dsh-collab-cmd", children: note }, idx))
    ] }),
    tab === "troubleshoot" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u9009\u62E9\u7406\u7531\uFF1A" }),
        nodeState.assignment.rationale
      ] }),
      nodeState.swapReason && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u6700\u8FD1\u5207\u6362\u539F\u56E0\uFF1A" }),
        nodeState.swapReason
      ] }),
      attempt?.errorMessage && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { color: "var(--fail)" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u6700\u8FD1\u9519\u8BEF\uFF1A" }),
        attempt.errorKind ? `[${attempt.errorKind}] ` : "",
        attempt.errorMessage
      ] }),
      (nodeState.status === "planned" || nodeState.status === "ready" || nodeState.status === "blocked") && readyCatalog.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("label", { htmlFor: "dsh-collab-swap-select", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u6362\u4E00\u4E2A\u6267\u884C\u6A21\u578B\uFF08\u672A\u5F00\u59CB\u524D\u53EF\u6539\uFF09\uFF1A" }) }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "select",
          {
            id: "dsh-collab-swap-select",
            className: "dsh-collab-input",
            value: `${nodeState.assignment.agent}|${nodeState.assignment.provider}|${nodeState.assignment.model}`,
            onChange: async (e) => {
              const [agent, provider, model] = e.target.value.split("|");
              if (!agent || !provider || !model) return;
              const m = readyCatalog.find((c) => c.agent === agent && c.provider === provider && c.model === model);
              const res = await swapAssignmentAction({
                runId: run.runId,
                nodeId: node.id,
                expectedVersion: nodeState.version,
                nextRoute: { agent, provider, model, effort: m?.defaultEffort ?? null },
                reason: "\u7528\u6237\u5728\u6392\u969C\u9762\u677F\u624B\u52A8\u5207\u6362"
              });
              setFeedbackMsg(res.ok ? "\u5DF2\u66F4\u65B0\u8BE5\u6B65\u9AA4\u6267\u884C\u6A21\u578B" : res.error ?? "\u5207\u6362\u5931\u8D25");
            },
            children: readyCatalog.map((c) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("option", { value: `${c.agent}|${c.provider}|${c.model}`, children: [
              c.displayName,
              " (",
              c.agent,
              ")"
            ] }, `${c.agent}:${c.provider}:${c.model}`))
          }
        )
      ] }),
      nodeState.status === "waiting_human" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "dsh-collab-banner-human", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { children: "\u4EBA\u5DE5\u4ECB\u5165\u5904\u7406" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "input",
          {
            type: "text",
            className: "dsh-collab-input",
            placeholder: "\u8F93\u5165\u7ED9\u4E0B\u4E00\u6B65\u7684\u6279\u793A\u6216\u4FEE\u590D\u5EFA\u8BAE\uFF08\u53EF\u9009\uFF09\u2026",
            value: guidanceInput,
            onChange: (e) => setGuidanceInput(e.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-primary",
              onClick: async () => {
                await resolveHumanAction({
                  runId: run.runId,
                  nodeId: node.id,
                  action: "retry",
                  guidance: guidanceInput.trim() || void 0
                });
                setGuidanceInput("");
              },
              children: "\u7EE7\u7EED\u91CD\u8DD1"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-ghost",
              onClick: () => resolveHumanAction({ runId: run.runId, nodeId: node.id, action: "skip" }),
              children: "\u8DF3\u8FC7\u6B64\u6B65"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-ghost",
              onClick: () => resolveHumanAction({ runId: run.runId, nodeId: node.id, action: "cancel" }),
              children: "\u7EC8\u6B62\u6B64\u6B65"
            }
          )
        ] })
      ] })
    ] })
  ] });
}

// src/client/components/RunFlowPanel.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
function RunFlowPanel(props) {
  const { run, catalog, connected, lastTicker, selectedNodeId, onSelectNode, transcripts } = props;
  const q = threeQuestions(run);
  const activeNode = run.plan.nodes.find((n) => n.id === selectedNodeId) ?? run.plan.nodes[0];
  const activeNodeRt = run.nodes[activeNode.id];
  const activeAttemptId = activeNodeRt.activeAttemptId ?? activeNodeRt.attemptIds.at(-1);
  const transcript = activeAttemptId ? transcripts[activeAttemptId] ?? [] : [];
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { style: { fontSize: 15 }, children: run.plan.goal }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { fontSize: 12, color: "var(--text-3)" }, children: [
            run.runId,
            " \xB7 \u72B6\u6001 ",
            run.status,
            " \xB7 \u4F30\u7B97\u82B1\u8D39 $",
            run.totalEstimatedSpendUsd.toFixed(3)
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
          run.status === "running" && !run.paused && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-ghost",
              onClick: () => pauseRunAction(run.runId),
              children: "\u6682\u505C\u8C03\u5EA6"
            }
          ),
          (run.paused || run.status === "needs_attention") && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: "dsh-collab-btn-primary",
              onClick: () => resumeRunAction(run.runId),
              children: "\u6062\u590D\u6267\u884C"
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, fontSize: 12 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: props.t("q.doing") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { children: q.whatDoing })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: props.t("q.stuck") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { children: q.whereStuck })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: props.t("q.needMe") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { children: q.needMe })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "dsh-collab-ticker", "aria-live": "polite", children: lastTicker ?? `\u96C6\u6210\u5206\u652F\uFF1A${run.integrationBranch} \xB7 \u5171 ${run.plan.nodes.length} \u6B65` }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", gap: 12, flex: 1, minHeight: 0, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        FlowCanvas,
        {
          run,
          connected,
          selectedNodeId: activeNode.id,
          onSelectNode
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        StepDrawer,
        {
          run,
          node: activeNode,
          nodeState: activeNodeRt,
          catalog,
          transcript
        }
      )
    ] })
  ] });
}

// src/client/components/CollabWorkbench.tsx
var import_jsx_runtime8 = require("react/jsx-runtime");
function CollabWorkbench(props) {
  const snap = (0, import_react5.useSyncExternalStore)(subscribeCollabStore, getCollabSnapshot);
  const [selectedNodeId, setSelectedNodeId] = (0, import_react5.useState)(null);
  const [viewTab, setViewTab] = (0, import_react5.useState)("auto");
  const tabInfo = props.useTabInfo?.();
  const paramRunId = typeof tabInfo?.tab?.navigation?.params?.runId === "string" ? tabInfo.tab.navigation.params.runId : null;
  const activeRunId = paramRunId ?? snap.selectedRunId ?? snap.runs[0]?.runId ?? null;
  const run = snap.runs.find((r) => r.runId === activeRunId) ?? null;
  const inboxCount = snap.runs.reduce((acc, r) => {
    const waitingNodes = Object.values(r.nodes).filter((n) => n.status === "waiting_human").length;
    const pendingGate = r.status === "awaiting_approval" && !r.approvedByUser || r.status === "awaiting_acceptance" ? 1 : 0;
    return acc + waitingNodes + pendingGate;
  }, 0);
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "dsh-collab-root", style: { padding: 12, gap: 10 }, children: [
    !snap.connected && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "dsh-collab-card", role: "status", children: props.t("status.disconnected") }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
          "button",
          {
            type: "button",
            className: viewTab === "auto" ? "dsh-collab-btn-primary" : "dsh-collab-btn-ghost",
            onClick: () => setViewTab("auto"),
            children: run && run.status === "awaiting_approval" && !run.approvedByUser ? props.t("stage.review") : props.t("stage.run")
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
          "button",
          {
            type: "button",
            className: viewTab === "inbox" ? "dsh-collab-btn-primary" : "dsh-collab-btn-ghost",
            onClick: () => setViewTab("inbox"),
            children: [
              props.t("stage.inbox"),
              " (",
              inboxCount,
              ")"
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
          "button",
          {
            type: "button",
            className: viewTab === "compose" ? "dsh-collab-btn-primary" : "dsh-collab-btn-ghost",
            onClick: () => setViewTab("compose"),
            children: props.t("stage.agents")
          }
        )
      ] }),
      snap.runs.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: snap.runs.map((r) => /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
        "button",
        {
          type: "button",
          className: r.runId === run?.runId ? "dsh-collab-btn-primary" : "dsh-collab-btn-ghost",
          onClick: () => {
            selectRun(r.runId);
            setViewTab("auto");
          },
          children: r.runId
        },
        r.runId
      )) })
    ] }),
    viewTab === "inbox" ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
      InboxPanel,
      {
        runs: snap.runs,
        onOpenStep: (rId, nId) => {
          selectRun(rId);
          setSelectedNodeId(nId);
          setViewTab("auto");
        }
      }
    ) : viewTab === "compose" || !run ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(ComposePanel, { t: props.t, catalog: snap.catalog }) : run.status === "awaiting_approval" && !run.approvedByUser ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(PlanReviewPanel, { t: props.t, run, catalog: snap.catalog }) : /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
      RunFlowPanel,
      {
        t: props.t,
        run,
        catalog: snap.catalog,
        connected: snap.connected,
        lastTicker: snap.lastTicker,
        selectedNodeId: selectedNodeId && run.nodes[selectedNodeId] ? selectedNodeId : run.plan.nodes[0].id,
        onSelectNode: setSelectedNodeId,
        transcripts: snap.transcripts
      }
    )
  ] });
}

// src/client/components/SettingsSection.tsx
var import_react6 = require("react");
var import_jsx_runtime9 = require("react/jsx-runtime");
function SettingsSection() {
  const [lbJson, setLbJson] = (0, import_react6.useState)("");
  const [statusMsg, setStatusMsg] = (0, import_react6.useState)(null);
  const [ccCount, setCcCount] = (0, import_react6.useState)(null);
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "dsh-collab-root", style: { padding: 12, gap: 12 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("strong", { style: { fontSize: 15 }, children: "DSH \u591A\u667A\u80FD\u4F53\u534F\u4F5C \xB7 \u6269\u5C55\u4E0E\u6570\u636E\u6E90\u8BBE\u7F6E" }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { style: { margin: 0, fontSize: 12, color: "var(--text-2)" }, children: "\u6240\u6709\u51ED\u8BC1\u7531\u7CFB\u7EDF\u51ED\u8BC1\u5E93\u5B89\u5168\u4FDD\u7BA1\uFF1B\u6B64\u5904\u4EC5\u8BFB\u53D6\u4E0E\u4FDD\u5B58\u975E\u5BC6\u94A5\u5143\u6570\u636E\u4E0E\u6392\u884C\u699C\u57FA\u51C6\u6570\u636E\u3002" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("strong", { children: "\u517C\u5BB9\u5916\u90E8\u5DE5\u5177\u914D\u7F6E\u626B\u63CF" }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { style: { margin: 0, fontSize: 12, color: "var(--text-2)" }, children: "\u53EA\u8BFB\u5BFC\u5165\u672C\u5730\u6269\u5C55\u914D\u7F6E\u7684\u540D\u79F0\u3001\u63A5\u53E3\u5730\u5740\u4E0E\u9ED8\u8BA4\u6A21\u578B\u540D\uFF0C\u7EDD\u4E0D\u8BFB\u53D6\u6216\u590D\u5236 API \u5BC6\u94A5\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "center" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-collab-btn-primary",
            onClick: async () => {
              const res = await importCcSwitchAction();
              if (res.ok) {
                setCcCount(res.count ?? 0);
                setStatusMsg(`\u5DF2\u5BFC\u5165 ${res.count ?? 0} \u6761\u975E\u5BC6\u94A5\u7AEF\u70B9\u5143\u6570\u636E`);
              } else {
                setStatusMsg(res.error ?? "\u626B\u63CF\u5931\u8D25");
              }
            },
            children: "\u626B\u63CF\u5BFC\u5165\u5143\u6570\u636E"
          }
        ),
        ccCount !== null && /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("span", { style: { fontSize: 12, color: "var(--ok)" }, children: [
          "\u5DF2\u53D1\u73B0 ",
          ccCount,
          " \u6761"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: "dsh-collab-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("strong", { children: "\u79BB\u7EBF\u5BFC\u5165\u6A21\u578B\u80FD\u529B\u6392\u884C\u699C\uFF08JSON\uFF09" }),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
        "textarea",
        {
          rows: 4,
          className: "dsh-collab-input",
          placeholder: "\u7C98\u8D34 Artificial Analysis \u6216\u81EA\u5B9A\u4E49\u6392\u884C\u699C JSON \u5FEB\u7167\u2026",
          value: lbJson,
          onChange: (e) => setLbJson(e.target.value)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { style: { display: "flex", gap: 8, alignItems: "center" }, children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
        "button",
        {
          type: "button",
          className: "dsh-collab-btn-primary",
          disabled: !lbJson.trim(),
          onClick: async () => {
            const res = await importLeaderboardAction(lbJson);
            setStatusMsg(res.ok ? `\u5DF2\u66F4\u65B0 ${res.count ?? 0} \u6761\u6A21\u578B\u699C\u5355\u8BB0\u5F55` : res.error ?? "\u5BFC\u5165\u5931\u8D25");
            if (res.ok) setLbJson("");
          },
          children: "\u5BFC\u5165\u699C\u5355\u6570\u636E"
        }
      ) })
    ] }),
    statusMsg && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { className: "dsh-collab-ticker", role: "status", children: statusMsg })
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
var import_jsx_runtime10 = require("react/jsx-runtime");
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
        ({ openWorkbench: open }) => /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("button", { type: "button", className: "dsh-collab-btn-ghost", onClick: () => open(), children: t("run.headerAction") })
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
    native.slots.inject(
      "settings.section",
      () => native.slots.register(
        {
          name: "settings.section",
          id: "dsh-collab-settings",
          order: 65,
          locale: COLLAB_LOCALE_NS,
          label: () => t("stage.settings")
        },
        SettingsSection
      )
    );
  });
}

    })();
    return module.exports;
  }
});
