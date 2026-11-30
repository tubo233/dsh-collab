// src/server/index.ts
import { homedir as homedir5 } from "node:os";
import { join as join13 } from "node:path";
import z from "@deepseek-ai/schemastery";

// src/drivers/acp.ts
import { existsSync as existsSync2 } from "node:fs";

// src/core/resilience.ts
var MAX_QUOTA_WAIT_MS = 6 * 60 * 60 * 1e3;
var DEFAULT_PROBE_MIN_INTERVAL_MS = 30 * 60 * 1e3;
var MAX_PROBE_INTERVAL_MS = 2 * 60 * 60 * 1e3;
function classifyError(rawText, exitCode) {
  const s = rawText.toLowerCase();
  if (s.includes("context_length_exceeded") || s.includes("context window") || s.includes("maximum context length")) {
    return "context_overflow";
  }
  if (s.includes("insufficient_credit") || s.includes("credit balance is too low") || s.includes("usage balance exhausted") || /\b402\b/.test(s)) {
    return "insufficient_credit";
  }
  if (s.includes("invalid_effort") || s.includes("reasoning_effort") && (s.includes("unsupported") || s.includes("invalid"))) {
    return "invalid_effort";
  }
  if (s.includes("model_not_found") || s.includes("unknown model") || s.includes("model unavailable")) {
    return "model_unavailable";
  }
  if (s.includes("401 unauthorized") || s.includes("not logged in") || s.includes("invalid api key") || s.includes("please run /login") || s.includes("authentication required")) {
    return "auth_expired";
  }
  if (s.includes("quota exceeded") || s.includes("insufficient_quota") || s.includes("usage limit reached") || s.includes("individual quota reached")) {
    return "quota_exhausted";
  }
  if (s.includes("429 too many") || s.includes("rate limit") || s.includes("overloaded_error")) {
    return "rate_limited";
  }
  if (s.includes("econnreset") || s.includes("etimedout") || s.includes("enotfound") || s.includes("network error") || s.includes("socket hang up")) {
    return "network";
  }
  if (s.includes("merge conflict") || s.includes("conflict (")) {
    return "merge_conflict";
  }
  if (s.includes("stall") || s.includes("watchdog")) {
    return "stall";
  }
  if (exitCode !== void 0 && exitCode !== 0 && (s.includes("sigkill") || s.includes("sigterm") || s.includes("segfault"))) {
    return "crash";
  }
  return "unknown";
}
function canAutoSwitchToRoute(candidate, budget, currentSpendUsd, conservativeTurnReserveUsd = 0.5) {
  if (!candidate) return { allowed: false, reason: "\u5019\u9009\u6A21\u578B\u4E0D\u5728\u672C\u673A\u76EE\u5F55\u4E2D" };
  if (!candidate.credentialReady) return { allowed: false, reason: "\u5019\u9009\u6A21\u578B\u51ED\u8BC1\u672A\u914D\u7F6E\u5C31\u7EEA" };
  const isMetered = candidate.billing === "pay-per-use" || candidate.billing === "unknown";
  if (isMetered && budget.maxSpend === null) {
    return { allowed: false, reason: "\u672A\u8BBE\u7F6E\u82B1\u8D39\u4E0A\u9650\uFF0C\u7981\u6B62\u81EA\u52A8\u5207\u6362\u5230\u6309\u91CF/\u672A\u77E5\u8BA1\u8D39\u6A21\u578B" };
  }
  if (isMetered && budget.maxSpend !== null) {
    if (currentSpendUsd + conservativeTurnReserveUsd > budget.maxSpend) {
      return {
        allowed: false,
        reason: `\u9884\u8BA1\u82B1\u8D39\u5C06\u8D85\u51FA\u9884\u7B97\u4E0A\u9650\uFF08\u5DF2\u7528 $${currentSpendUsd.toFixed(2)} + \u9884\u7559 $${conservativeTurnReserveUsd.toFixed(2)} > $${budget.maxSpend.toFixed(2)}\uFF09`
      };
    }
  }
  return { allowed: true };
}
function createInitialBreaker(groupId) {
  return {
    groupId,
    status: "closed",
    probeMinIntervalMs: DEFAULT_PROBE_MIN_INTERVAL_MS,
    consecutiveProbeFailures: 0
  };
}
function openBreaker(breaker, reason, nowMs, recoverAtMs, recoverSource = "unknown") {
  const isProbeFailure = breaker.status === "half_open";
  const failures = isProbeFailure ? breaker.consecutiveProbeFailures + 1 : 0;
  const nextInterval = isProbeFailure ? Math.min(MAX_PROBE_INTERVAL_MS, breaker.probeMinIntervalMs * 2) : DEFAULT_PROBE_MIN_INTERVAL_MS;
  return {
    ...breaker,
    status: "open",
    openedAt: new Date(nowMs).toISOString(),
    reason,
    recoverAt: recoverAtMs !== void 0 ? new Date(recoverAtMs).toISOString() : breaker.recoverAt,
    recoverSource,
    probeInFlightNodeId: void 0,
    probeMinIntervalMs: nextInterval,
    consecutiveProbeFailures: failures
  };
}
function canAttemptOnBreaker(breaker, nodeId, nowMs) {
  if (breaker.status === "closed") {
    return { allowed: true, asProbe: false, nextBreaker: breaker };
  }
  if (breaker.status === "half_open") {
    if (breaker.probeInFlightNodeId === nodeId) {
      return { allowed: true, asProbe: true, nextBreaker: breaker };
    }
    return { allowed: false, asProbe: false, nextBreaker: breaker };
  }
  const recoverMs = breaker.recoverAt ? Date.parse(breaker.recoverAt) : void 0;
  const lastProbeMs = breaker.lastProbeAt ? Date.parse(breaker.lastProbeAt) : breaker.openedAt ? Date.parse(breaker.openedAt) : 0;
  const intervalReady = nowMs - lastProbeMs >= breaker.probeMinIntervalMs;
  const recoverReady = recoverMs === void 0 || nowMs >= recoverMs;
  if (recoverReady && intervalReady) {
    return {
      allowed: true,
      asProbe: true,
      nextBreaker: {
        ...breaker,
        status: "half_open",
        probeInFlightNodeId: nodeId,
        lastProbeAt: new Date(nowMs).toISOString()
      }
    };
  }
  const waitUntilMs = Math.max(recoverMs ?? nowMs + breaker.probeMinIntervalMs, lastProbeMs + breaker.probeMinIntervalMs);
  return { allowed: false, asProbe: false, nextBreaker: breaker, waitUntilMs };
}
function closeBreakerOnProbeSuccess(breaker) {
  return {
    ...breaker,
    status: "closed",
    openedAt: void 0,
    reason: void 0,
    recoverAt: void 0,
    recoverSource: void 0,
    probeInFlightNodeId: void 0,
    probeMinIntervalMs: DEFAULT_PROBE_MIN_INTERVAL_MS,
    consecutiveProbeFailures: 0
  };
}
function decideErrorResponse(input) {
  const { errorKind, currentRoute, fallbacks, catalog, breakers, quotaPolicy, budget, currentSpendUsd, sameErrorRetries, nowMs, explicitRecoverMs } = input;
  if (errorKind === "network" || errorKind === "rate_limited") {
    if (sameErrorRetries < 5) {
      return { action: "retry_same", reason: `\u77AC\u6001\u9519\u8BEF\uFF08${errorKind}\uFF09\uFF0C\u6309\u6307\u6570\u9000\u907F\u539F\u4F1A\u8BDD\u7EED\u63A5` };
    }
  }
  if (errorKind === "invalid_effort" && currentRoute.effort !== null) {
    return {
      action: "retry_same",
      stripEffort: true,
      reason: `\u601D\u8003\u6DF1\u5EA6\u53C2\u6570 "${currentRoute.effort}" \u88AB\u62D2\u7EDD\uFF0C\u5DF2\u81EA\u52A8\u79FB\u9664\u5E76\u91CD\u8BD5`
    };
  }
  if (errorKind === "context_overflow") {
    if (sameErrorRetries === 0) {
      return {
        action: "retry_new_session_handoff",
        selectedRoute: currentRoute,
        reason: "\u4E0A\u4E0B\u6587\u7A97\u53E3\u6EA2\u51FA\uFF0C\u7981\u6B62\u7EED\u63A5\u65E7\u4F1A\u8BDD\uFF0C\u4F7F\u7528\u63A5\u624B\u5305\u65B0\u5F00\u4F1A\u8BDD\u7EE7\u7EED"
      };
    }
  }
  if (errorKind === "task_failure" || errorKind === "verification_failed" || errorKind === "merge_conflict" || errorKind === "unknown") {
    return { action: "escalate_host", reason: `\u903B\u8F91\u6216\u9A8C\u6536\u7C7B\u5F02\u5E38\uFF08${errorKind}\uFF09\uFF0C\u4EA4\u4E3B\u6301\u4EBA\u4F1A\u8BCA` };
  }
  if (errorKind === "quota_exhausted" && quotaPolicy.mode !== "fallback") {
    const estimatedRecoverMs = explicitRecoverMs ?? nowMs + 5 * 60 * 60 * 1e3 + 6e4;
    const rawWaitMs = Math.max(6e4, estimatedRecoverMs - nowMs);
    const maxAllowedMs = quotaPolicy.mode === "wait" ? MAX_QUOTA_WAIT_MS : Math.min(quotaPolicy.minutes * 6e4, MAX_QUOTA_WAIT_MS);
    if (rawWaitMs <= maxAllowedMs) {
      return {
        action: "wait_quota",
        waitUntilMs: nowMs + rawWaitMs,
        reason: `\u989D\u5EA6\u6682\u5C3D\uFF0C\u6309\u7B56\u7565\u7B49\u5F85\u81F3\u6062\u590D\uFF08${Math.round(rawWaitMs / 6e4)} \u5206\u949F\u5185\uFF0C\u4E0D\u6D88\u8017\u5C1D\u8BD5\u6B21\u6570\uFF09`
      };
    }
  }
  const currentEntry = catalog.find(
    (c) => c.agent === currentRoute.agent && c.provider === currentRoute.provider && c.model === currentRoute.model
  );
  for (const fb of fallbacks) {
    const fbEntry = catalog.find(
      (c) => c.agent === fb.agent && c.provider === fb.provider && c.model === fb.model
    );
    if (!fbEntry) continue;
    if (errorKind === "model_unavailable" && fb.model === currentRoute.model && fb.provider === currentRoute.provider) {
      continue;
    }
    if (errorKind === "quota_exhausted" || errorKind === "auth_expired" || errorKind === "insufficient_credit") {
      if (currentEntry && fbEntry.quotaGroup === currentEntry.quotaGroup) continue;
      const br = breakers[fbEntry.quotaGroup];
      if (br && br.status === "open") continue;
    }
    const spendCheck = canAutoSwitchToRoute(fbEntry, budget, currentSpendUsd);
    if (!spendCheck.allowed) continue;
    return {
      action: "switch_fallback",
      selectedRoute: { agent: fb.agent, provider: fb.provider, model: fb.model, effort: fb.effort },
      reason: `\u56E0 ${errorKind} \u81EA\u52A8\u5207\u6362\u81F3\u5907\u9009 ${fb.agent}:${fb.provider}/${fb.model}`
    };
  }
  return {
    action: "waiting_human",
    reason: `\u56E0 ${errorKind} \u65E0\u6CD5\u7EE7\u7EED\u4E14\u65E0\u53EF\u7528\u5907\u9009\u65B9\u6848\uFF0C\u8F6C\u4EA4\u4EBA\u5DE5\u5904\u7406`
  };
}

// src/drivers/process-tree.ts
import { execFile as execFile2, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join as join2, resolve } from "node:path";
import { promisify as promisify2 } from "node:util";

// src/runtime/repo-lock.ts
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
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
  constructor(locksRoot = join(homedir(), ".dsh-collab", "locks")) {
    this.locksRoot = locksRoot;
  }
  lockDir(repoKeyHash) {
    return join(this.locksRoot, `${repoKeyHash}.lockdir`);
  }
  lockFile(repoKeyHash) {
    return join(this.lockDir(repoKeyHash), "owner.json");
  }
  async readOwner(repoKeyHash) {
    try {
      const raw = await readFile(this.lockFile(repoKeyHash), "utf8");
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  async acquire(input) {
    await mkdir(this.locksRoot, { recursive: true });
    const dir = this.lockDir(input.repoKeyHash);
    const startTime = await getProcessStartTime(process.pid);
    const tryMkdir = async (epoch) => {
      await mkdir(dir);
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

// src/drivers/process-tree.ts
var execFileAsync2 = promisify2(execFile2);
function resolveShimCommand(binPath) {
  if (process.platform !== "win32" || !/\.cmd$/i.test(binPath)) {
    return { cmd: binPath, baseArgs: [] };
  }
  if (!existsSync(binPath)) {
    return { cmd: binPath, baseArgs: [] };
  }
  const content = readFileSync(binPath, "utf8");
  const dp0 = dirname(binPath);
  const match = content.match(/"%dp0%\\([^"]+\.(?:m?js|cjs))"/i) ?? content.match(/"%~dp0\\([^"]+\.(?:m?js|cjs))"/i);
  if (match && match[1]) {
    const targetJs = resolve(dp0, match[1]);
    if (existsSync(targetJs)) {
      const localNode = join2(dp0, "node.exe");
      const nodeExe = existsSync(localNode) ? localNode : process.execPath;
      return { cmd: nodeExe, baseArgs: [targetJs] };
    }
  }
  return { cmd: binPath, baseArgs: [] };
}
async function findExecutableOnPath(names) {
  const tool = process.platform === "win32" ? "where.exe" : "which";
  for (const name2 of names) {
    try {
      const { stdout } = await execFileAsync2(tool, [name2], { windowsHide: true, timeout: 4e3 });
      const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && existsSync(l));
      if (lines.length === 0) continue;
      const exe = lines.find((l) => /\.exe$/i.test(l));
      if (exe) return { cmd: exe, baseArgs: [] };
      const cmdShim = lines.find((l) => /\.cmd$/i.test(l));
      if (cmdShim) return resolveShimCommand(cmdShim);
      return { cmd: lines[0], baseArgs: [] };
    } catch {
    }
  }
  return null;
}
var SAFE_MINIMAL_ENV_KEYS = process.platform === "win32" ? ["PATH", "Path", "SYSTEMROOT", "SystemRoot", "COMSPEC", "ComSpec", "TEMP", "TMP", "USERPROFILE", "HOME", "APPDATA", "LOCALAPPDATA", "PATHEXT", "NODE_OPTIONS"] : ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "USER"];
function buildMinimalEnv(extra = {}) {
  const env = {};
  for (const k of SAFE_MINIMAL_ENV_KEYS) {
    const val = process.env[k];
    if (val !== void 0) env[k] = val;
  }
  for (const [k, v] of Object.entries(extra)) {
    env[k] = v;
  }
  return env;
}
async function spawnManagedProcess(executable, args, opts) {
  const child = spawn(executable.cmd, [...executable.baseArgs, ...args], {
    cwd: opts.cwd,
    env: opts.env ?? buildMinimalEnv(),
    shell: false,
    windowsHide: true,
    detached: process.platform !== "win32",
    stdio: opts.stdio ?? ["pipe", "pipe", "pipe"]
  });
  const pid = child.pid ?? -1;
  const earlyStdout = [];
  const earlyStderr = [];
  let closed = false;
  let closedCode = null;
  let subscriber = null;
  child.stdout?.on("data", (chunk) => {
    if (subscriber) subscriber.onStdout?.(chunk);
    else earlyStdout.push(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    if (subscriber) subscriber.onStderr?.(chunk);
    else earlyStderr.push(chunk);
  });
  child.on("close", (code) => {
    closed = true;
    closedCode = code;
    subscriber?.onClose?.(code);
  });
  const startTime = pid > 0 ? await getProcessStartTime(pid) : null;
  return {
    child,
    pid,
    startTime,
    subscribeOutput(handlers) {
      subscriber = handlers;
      for (const c of earlyStdout.splice(0)) handlers.onStdout?.(c);
      for (const c of earlyStderr.splice(0)) handlers.onStderr?.(c);
      if (closed) handlers.onClose?.(closedCode);
    },
    async killTree() {
      if (pid <= 0 || !isPidAlive(pid)) return "already_dead";
      if (startTime !== null) {
        const currentStart = await getProcessStartTime(pid);
        if (currentStart !== null && currentStart !== startTime) {
          return "identity_mismatch";
        }
      }
      if (process.platform === "win32") {
        try {
          await execFileAsync2("taskkill", ["/PID", String(pid), "/T", "/F"], {
            windowsHide: true,
            timeout: 5e3
          });
          return "killed";
        } catch {
          return isPidAlive(pid) ? "identity_mismatch" : "already_dead";
        }
      }
      try {
        process.kill(-pid, "SIGKILL");
        return "killed";
      } catch {
        try {
          child.kill("SIGKILL");
          return "killed";
        } catch {
          return "already_dead";
        }
      }
    }
  };
}
async function startStreamingCliSession(opts) {
  const proc = await spawnManagedProcess(opts.executable, opts.args, {
    cwd: opts.cwd,
    env: opts.env ?? buildMinimalEnv()
  });
  if (opts.stdinText !== void 0) {
    proc.child.stdin?.write(opts.stdinText, "utf8");
    proc.child.stdin?.end();
  }
  const onAbort = () => {
    void proc.killTree();
  };
  opts.signal.addEventListener("abort", onAbort, { once: true });
  const events = {
    async *[Symbol.asyncIterator]() {
      const queue = [];
      let notify = null;
      let ended = false;
      let stderrAll = "";
      let sawAssistantContent = false;
      let sawError = false;
      const push = (ev) => {
        if (ev.kind === "message_delta" && ev.text.trim().length > 0) sawAssistantContent = true;
        if (ev.kind === "file_change") sawAssistantContent = true;
        if (ev.kind === "error") sawError = true;
        queue.push(ev);
        notify?.();
        notify = null;
      };
      let buf = "";
      proc.subscribeOutput({
        onStdout(chunk) {
          buf += chunk.toString("utf8");
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? "";
          for (const line of lines) {
            for (const ev of opts.parseLine(line)) push(ev);
          }
        },
        onStderr(chunk) {
          stderrAll += chunk.toString("utf8");
        },
        onClose(code) {
          if (buf.trim()) {
            for (const ev of opts.parseLine(buf)) push(ev);
          }
          const exitCode = code ?? 1;
          if (exitCode !== 0 && !sawError) {
            push({
              kind: "error",
              errorKind: classifyError(stderrAll, exitCode),
              message: stderrAll.trim() || `${opts.driverLabel} exited with code ${exitCode}`
            });
          } else if (exitCode === 0 && opts.detectEmptySuccessAsError && !sawAssistantContent && !sawError) {
            push({
              kind: "error",
              errorKind: classifyError(stderrAll || "empty response with exit 0"),
              message: `${opts.driverLabel} returned exit 0 with empty response (${stderrAll.trim() || "possible silent quota/auth rejection"})`
            });
          } else if (!sawError) {
            push({ kind: "turn_end", exitCode });
          }
          ended = true;
          opts.signal.removeEventListener("abort", onAbort);
          notify?.();
        }
      });
      while (!ended || queue.length > 0) {
        if (queue.length > 0) {
          yield queue.shift();
          continue;
        }
        await new Promise((resolve4) => {
          notify = resolve4;
        });
      }
    }
  };
  return {
    pid: proc.pid,
    processStartTime: proc.startTime,
    events,
    async interrupt() {
      await proc.killTree();
    },
    async dispose() {
      await proc.killTree();
    }
  };
}

// src/drivers/acp.ts
async function resolveAcpExecutable(spec, cfg) {
  const explicit = cfg?.cmd ?? process.env.DSH_COLLAB_ACP_BIN;
  if (explicit && existsSync2(explicit)) {
    return { exe: resolveShimCommand(explicit), args: cfg?.args ?? [] };
  }
  const binNames = spec.route.provider === "dsh" ? ["dsh"] : ["dsh", "opencode"];
  const found = await findExecutableOnPath(binNames);
  if (!found) {
    throw new Error("ACP_EXECUTABLE_NOT_FOUND: \u672A\u627E\u5230 ACP \u517C\u5BB9\u4EE3\u7406\u53EF\u6267\u884C\u6587\u4EF6");
  }
  const defaultArgs = cfg?.args ?? (binNames[0] === "dsh" ? ["--profile", "acp"] : ["acp"]);
  return { exe: found, args: defaultArgs };
}
var AcpDriver = class {
  id = "acp";
  supportsSteer = false;
  cfg;
  constructor(cfg) {
    this.cfg = cfg;
  }
  async start(spec, signal) {
    const { exe, args } = await resolveAcpExecutable(spec, this.cfg);
    const proc = await spawnManagedProcess(exe, args, {
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env)
    });
    const onAbort = () => {
      void proc.killTree();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    let nextRpcId = 1;
    const pendingRpc = /* @__PURE__ */ new Map();
    const sendRequest = (method, params) => {
      const id = nextRpcId++;
      return new Promise((resolve4, reject) => {
        pendingRpc.set(id, { resolve: resolve4, reject });
        const frame = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
        proc.child.stdin?.write(frame, "utf8");
      });
    };
    const events = {
      async *[Symbol.asyncIterator]() {
        const queue = [];
        let notify = null;
        let ended = false;
        let stderrAll = "";
        const wake = () => {
          const fn = notify;
          notify = null;
          fn?.();
        };
        const push = (ev) => {
          queue.push(ev);
          wake();
        };
        let buf = "";
        proc.subscribeOutput({
          onStdout(chunk) {
            buf += chunk.toString("utf8");
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? "";
            for (const raw of lines) {
              const line = raw.trim();
              if (!line.startsWith("{")) continue;
              let msg;
              try {
                msg = JSON.parse(line);
              } catch {
                continue;
              }
              if (typeof msg.id === "number" && pendingRpc.has(msg.id)) {
                const p = pendingRpc.get(msg.id);
                pendingRpc.delete(msg.id);
                if (msg.error) {
                  const em = String(msg.error.message ?? "ACP RPC error");
                  p.reject(new Error(em));
                } else {
                  p.resolve(msg.result);
                }
                continue;
              }
              if (msg.method === "session/update" && msg.params && typeof msg.params === "object") {
                const p = msg.params;
                if (p.kind === "message_delta" && p.text) push({ kind: "message_delta", text: p.text });
                else if (p.kind === "thinking_delta" && p.text) push({ kind: "thinking_delta", text: p.text });
                else if (p.kind === "tool_call" && p.toolName) push({ kind: "tool_call", toolName: p.toolName });
                else if (p.kind === "error" && p.message) {
                  push({ kind: "error", errorKind: classifyError(p.message), message: p.message });
                }
              }
            }
          },
          onStderr(chunk) {
            stderrAll += chunk.toString("utf8");
          },
          onClose(code) {
            for (const [, p] of pendingRpc) {
              p.reject(new Error(stderrAll.trim() || `ACP exited cleanly or with code ${code ?? 1}`));
            }
            pendingRpc.clear();
            if (!ended) {
              ended = true;
              signal.removeEventListener("abort", onAbort);
              wake();
            }
          }
        });
        void (async () => {
          try {
            await sendRequest("initialize", { protocolVersion: 1, clientCapabilities: { tools: false } });
            const sess = await sendRequest("session/new", {
              cwd: spec.cwd,
              model: spec.route.model,
              permissionProfile: spec.permission
            });
            const promptRes = await sendRequest("session/prompt", {
              sessionId: sess?.sessionId ?? spec.attemptId,
              prompt: spec.promptText
            });
            push({ kind: "turn_end", exitCode: 0, summary: promptRes?.summary });
          } catch (err) {
            const m = err instanceof Error ? err.message : String(err);
            push({ kind: "error", errorKind: classifyError(m), message: m });
          } finally {
            ended = true;
            signal.removeEventListener("abort", onAbort);
            proc.child.stdin?.end();
            await proc.killTree();
            wake();
          }
        })();
        while (!ended || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift();
            continue;
          }
          await new Promise((resolve4) => {
            notify = resolve4;
          });
        }
      }
    };
    return {
      pid: proc.pid,
      processStartTime: proc.startTime,
      events,
      async interrupt() {
        await proc.killTree();
      },
      async dispose() {
        await proc.killTree();
      }
    };
  }
};

// src/drivers/claude.ts
import { existsSync as existsSync3 } from "node:fs";
function resolveClaudeExecutable() {
  const explicit = process.env.DSH_COLLAB_CLAUDE_BIN;
  if (explicit && existsSync3(explicit)) {
    return Promise.resolve(resolveShimCommand(explicit));
  }
  return findExecutableOnPath(["claude"]);
}
function claudePermissionArgs(permission) {
  switch (permission) {
    case "read-only":
      return ["--permission-mode", "plan"];
    case "workspace-write":
      return ["--permission-mode", "acceptEdits"];
    case "full-auto":
      return ["--dangerously-skip-permissions"];
  }
}
function buildClaudeArgs(spec) {
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--strict-mcp-config",
    ...claudePermissionArgs(spec.permission)
  ];
  if (spec.route.model) {
    args.push("--model", spec.route.model);
  }
  if (spec.route.effort !== null) {
    args.push("--effort", spec.route.effort);
  }
  return args;
}
function parseClaudeStreamLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return [];
  let obj;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    return [];
  }
  const out = [];
  const type = String(obj.type ?? "");
  if (type === "assistant" && obj.message && typeof obj.message === "object") {
    const content = obj.message.content;
    if (Array.isArray(content)) {
      for (const blk of content) {
        if (!blk || typeof blk !== "object") continue;
        const b = blk;
        if (b.type === "text" && b.text) out.push({ kind: "message_delta", text: b.text });
        else if (b.type === "thinking" && b.thinking) out.push({ kind: "thinking_delta", text: b.thinking });
        else if (b.type === "tool_use" && b.name) {
          out.push({ kind: "tool_call", toolName: b.name, argsSummary: JSON.stringify(b.input ?? {}).slice(0, 120) });
        }
      }
    }
  } else if (type === "result") {
    if (obj.is_error) {
      const msg = String(obj.result ?? "Claude returned error result");
      out.push({ kind: "error", errorKind: classifyError(msg), message: msg });
    } else {
      const u = obj.usage;
      if (u) {
        out.push({
          kind: "usage",
          inputTokens: u.input_tokens ?? 0,
          cachedInputTokens: u.cache_read_input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          estimatedCostUsd: typeof obj.total_cost_usd === "number" ? obj.total_cost_usd : void 0
        });
      }
      if (typeof obj.result === "string" && obj.result.trim()) {
        out.push({ kind: "message_delta", text: obj.result });
      }
    }
  } else if (type === "error") {
    const msg = String(obj.error?.message ?? obj.message ?? "Claude error");
    out.push({ kind: "error", errorKind: classifyError(msg), message: msg });
  }
  return out;
}
var ClaudeDriver = class {
  id = "claude";
  supportsSteer = false;
  async start(spec, signal) {
    const exe = await resolveClaudeExecutable();
    if (!exe) {
      throw new Error("CLAUDE_NOT_FOUND: \u672A\u627E\u5230\u672C\u673A claude \u53EF\u6267\u884C\u6587\u4EF6");
    }
    return startStreamingCliSession({
      driverLabel: "claude",
      executable: exe,
      args: buildClaudeArgs(spec),
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
      stdinText: spec.promptText,
      signal,
      parseLine: parseClaudeStreamLine
    });
  }
};

// src/drivers/cli-generic.ts
import { existsSync as existsSync4 } from "node:fs";
function parseGenericStreamJsonLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (!trimmed.startsWith("{")) {
    return [{ kind: "message_delta", text: trimmed }];
  }
  let obj;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    return [{ kind: "message_delta", text: trimmed }];
  }
  const out = [];
  const type = String(obj.type ?? "");
  if (type === "error" || obj.is_error === true || obj.error) {
    const msg = String(
      obj.error?.message ?? obj.message ?? obj.result ?? "CLI reported error"
    );
    out.push({ kind: "error", errorKind: classifyError(msg), message: msg });
    return out;
  }
  const textCandidate = typeof obj.text === "string" ? obj.text : typeof obj.content === "string" ? obj.content : typeof obj.delta === "string" ? obj.delta : typeof obj.response === "string" ? obj.response : typeof obj.result === "string" ? obj.result : void 0;
  if (textCandidate) {
    out.push({ kind: "message_delta", text: textCandidate });
  }
  if (obj.usage && typeof obj.usage === "object") {
    const u = obj.usage;
    out.push({
      kind: "usage",
      inputTokens: u.input_tokens ?? 0,
      cachedInputTokens: u.cached_input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0
    });
  }
  return out;
}
var GENERIC_CLI_PROFILES = {
  grok: {
    id: "grok",
    binaryNames: ["grok"],
    envVar: "DSH_COLLAB_GROK_BIN",
    buildArgs: (spec) => [
      "-p",
      "--output-format",
      "streaming-json",
      "--offline",
      "--no-mcp",
      ...spec.route.model ? ["-m", spec.route.model] : []
    ],
    parseLine: parseGenericStreamJsonLine
  },
  agy: {
    id: "agy",
    binaryNames: ["agy", "antigravity"],
    envVar: "DSH_COLLAB_AGY_BIN",
    detectEmptyExitZero: true,
    buildArgs: (spec) => [
      "-p",
      "--output-format",
      "stream-json",
      ...spec.route.model ? ["--model", spec.route.model] : [],
      ...spec.permission === "read-only" ? ["--read-only"] : []
    ],
    parseLine: parseGenericStreamJsonLine
  },
  qwen: {
    id: "qwen",
    binaryNames: ["qwen"],
    envVar: "DSH_COLLAB_QWEN_BIN",
    buildArgs: (spec) => [
      "-p",
      "--output-format",
      "stream-json",
      ...spec.route.model ? ["-m", spec.route.model] : []
    ],
    parseLine: parseGenericStreamJsonLine
  },
  opencode: {
    id: "opencode",
    binaryNames: ["opencode"],
    envVar: "DSH_COLLAB_OPENCODE_BIN",
    buildArgs: (spec) => [
      "run",
      "--format",
      "json",
      ...spec.route.model ? ["-m", spec.route.model] : []
    ],
    parseLine: parseGenericStreamJsonLine
  },
  gemini: {
    id: "gemini",
    binaryNames: ["gemini"],
    envVar: "DSH_COLLAB_GEMINI_BIN",
    buildArgs: (spec) => [
      "-p",
      "--output-format",
      "stream-json",
      ...spec.route.model ? ["-m", spec.route.model] : []
    ],
    parseLine: parseGenericStreamJsonLine
  },
  pi: {
    id: "pi",
    binaryNames: ["pi"],
    envVar: "DSH_COLLAB_PI_BIN",
    buildArgs: (spec) => [
      "--mode",
      "json",
      ...spec.route.model ? ["--model", spec.route.model] : []
    ],
    parseLine: parseGenericStreamJsonLine
  }
};
async function resolveGenericCliExecutable(kind) {
  const profile = GENERIC_CLI_PROFILES[kind];
  const explicit = process.env[profile.envVar];
  if (explicit && existsSync4(explicit)) {
    return resolveShimCommand(explicit);
  }
  return findExecutableOnPath(profile.binaryNames);
}
var GenericCliDriver = class {
  id;
  supportsSteer = false;
  constructor(kind) {
    this.id = kind;
  }
  async start(spec, signal) {
    const profile = GENERIC_CLI_PROFILES[this.id];
    const exe = await resolveGenericCliExecutable(this.id);
    if (!exe) {
      throw new Error(`${this.id.toUpperCase()}_NOT_FOUND: \u672A\u627E\u5230\u672C\u673A ${this.id} \u53EF\u6267\u884C\u6587\u4EF6`);
    }
    return startStreamingCliSession({
      driverLabel: this.id,
      executable: exe,
      args: profile.buildArgs(spec),
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env),
      stdinText: spec.promptText,
      signal,
      parseLine: profile.parseLine,
      detectEmptySuccessAsError: profile.detectEmptyExitZero
    });
  }
};
function createGenericCliDrivers() {
  return Object.keys(GENERIC_CLI_PROFILES).map((k) => new GenericCliDriver(k));
}

// src/drivers/codex.ts
import { existsSync as existsSync5 } from "node:fs";
import { join as join3 } from "node:path";
function resolveCodexExecutable() {
  const explicit = process.env.DSH_COLLAB_CODEX_BIN;
  if (explicit && existsSync5(explicit)) {
    return Promise.resolve(resolveShimCommand(explicit));
  }
  if (process.platform === "win32" && process.env.APPDATA) {
    const entryJs = join3(process.env.APPDATA, "npm", "node_modules", "@openai", "codex", "bin", "codex.js");
    if (existsSync5(entryJs)) {
      return Promise.resolve({ cmd: process.execPath, baseArgs: [entryJs] });
    }
  }
  return findExecutableOnPath(["codex"]);
}
function codexSandboxArgs(permission) {
  switch (permission) {
    case "read-only":
      return ["-s", "read-only"];
    case "workspace-write":
      return ["-s", "workspace-write"];
    case "full-auto":
      return ["--dangerously-bypass-approvals-and-sandbox"];
  }
}
function buildCodexExecArgs(spec, lastMessagePath) {
  const args = [
    "exec",
    "--json",
    "--skip-git-repo-check",
    "-C",
    spec.cwd,
    ...codexSandboxArgs(spec.permission),
    "-o",
    lastMessagePath
  ];
  if (spec.route.model) {
    args.push("-m", spec.route.model);
  }
  if (spec.route.effort !== null) {
    args.push("-c", `model_reasoning_effort=${spec.route.effort}`);
  }
  args.push("-");
  return args;
}
function parseCodexJsonlLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return [];
  let obj;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    return [];
  }
  const type = String(obj.type ?? "");
  const out = [];
  if (type === "item.completed" && obj.item && typeof obj.item === "object") {
    const item = obj.item;
    if (item.type === "agent_message" && item.text) {
      out.push({ kind: "message_delta", text: item.text });
    } else if (item.type === "reasoning" && item.text) {
      out.push({ kind: "thinking_delta", text: item.text });
    } else if (item.type === "command_execution") {
      out.push({
        kind: "tool_result",
        toolName: "shell",
        ok: item.exit_code === 0,
        summary: item.command
      });
    }
  } else if (type === "item.started" && obj.item && typeof obj.item === "object") {
    const item = obj.item;
    if (item.type === "command_execution") {
      out.push({ kind: "tool_call", toolName: "shell", argsSummary: item.command });
    }
  } else if (type === "turn.completed" && obj.usage && typeof obj.usage === "object") {
    const u = obj.usage;
    out.push({
      kind: "usage",
      inputTokens: u.input_tokens ?? 0,
      cachedInputTokens: u.cached_input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0
    });
  } else if (type === "error" || type === "turn.failed") {
    const msg = String(obj.message ?? obj.error?.message ?? "Codex failed");
    out.push({ kind: "error", errorKind: classifyError(msg), message: msg });
  }
  return out;
}
var CodexDriver = class {
  id = "codex";
  supportsSteer = false;
  async start(spec, signal) {
    const exe = await resolveCodexExecutable();
    if (!exe) {
      throw new Error("CODEX_NOT_FOUND: \u672A\u627E\u5230\u672C\u673A codex \u53EF\u6267\u884C\u6587\u4EF6");
    }
    const lastMsgPath = join3(spec.cwd, ".collab-node", "last-message.md");
    const args = buildCodexExecArgs(spec, lastMsgPath);
    const proc = await spawnManagedProcess(exe, args, {
      cwd: spec.cwd,
      env: buildMinimalEnv(spec.env)
    });
    proc.child.stdin?.write(spec.promptText, "utf8");
    proc.child.stdin?.end();
    const onAbort = () => {
      void proc.killTree();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    const events = {
      async *[Symbol.asyncIterator]() {
        const queue = [];
        let notify = null;
        let ended = false;
        let stderrAll = "";
        const push = (ev) => {
          queue.push(ev);
          notify?.();
          notify = null;
        };
        let buf = "";
        proc.subscribeOutput({
          onStdout(chunk) {
            buf += chunk.toString("utf8");
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? "";
            for (const line of lines) {
              for (const ev of parseCodexJsonlLine(line)) push(ev);
            }
          },
          onStderr(chunk) {
            stderrAll += chunk.toString("utf8");
          },
          onClose(code) {
            if (buf.trim()) {
              for (const ev of parseCodexJsonlLine(buf)) push(ev);
            }
            const exitCode = code ?? 1;
            if (exitCode !== 0 && !queue.some((e) => e.kind === "error")) {
              push({
                kind: "error",
                errorKind: classifyError(stderrAll, exitCode),
                message: stderrAll.trim() || `codex exited with code ${exitCode}`
              });
            } else {
              push({ kind: "turn_end", exitCode });
            }
            ended = true;
            signal.removeEventListener("abort", onAbort);
            notify?.();
          }
        });
        while (!ended || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift();
            continue;
          }
          await new Promise((resolve4) => {
            notify = resolve4;
          });
        }
      }
    };
    return {
      pid: proc.pid,
      processStartTime: proc.startTime,
      events,
      async interrupt() {
        await proc.killTree();
      },
      async dispose() {
        await proc.killTree();
      }
    };
  }
};

// src/drivers/dsh-subagent.ts
import { existsSync as existsSync6, readFileSync as readFileSync2, realpathSync } from "node:fs";
import { join as join4 } from "node:path";
import { ReasoningEffortId } from "@deepseek-ai/dsh-llm";
function verifyDshSubagentBoundary(agent, meta, getEffectiveCwd) {
  const sentinelFile = join4(meta.realWorktreePath, ".collab-node", "worktree-sentinel.json");
  if (!existsSync6(meta.realWorktreePath) || !existsSync6(sentinelFile)) {
    return {
      ok: false,
      reason: `WORKTREE_MISSING: \u72EC\u7ACB\u5DE5\u4F5C\u533A ${meta.realWorktreePath} \u4E0D\u5B58\u5728\u6216\u54E8\u5175\u4E22\u5931\uFF0C\u62D2\u7EDD\u6267\u884C\u4EE5\u4FDD\u62A4\u4E3B\u4ED3\u5E93`
    };
  }
  try {
    const sentinel = JSON.parse(readFileSync2(sentinelFile, "utf8"));
    if (sentinel.attemptId !== meta.attemptId) {
      return {
        ok: false,
        reason: `SENTINEL_MISMATCH: \u5DE5\u4F5C\u533A\u54E8\u5175\u5C5E\u4E8E ${sentinel.attemptId ?? "unknown"}\uFF0C\u975E\u5F53\u524D\u5C1D\u8BD5 ${meta.attemptId}`
      };
    }
  } catch {
    return { ok: false, reason: "SENTINEL_CORRUPT: \u65E0\u6CD5\u8BFB\u53D6\u5DE5\u4F5C\u533A\u54E8\u5175" };
  }
  const rawEffective = getEffectiveCwd?.(agent) ?? agent.session?.header?.cwd;
  if (rawEffective) {
    try {
      const normEffective = realpathSync(rawEffective);
      const normExpected = realpathSync(meta.realWorktreePath);
      if (normEffective.toLowerCase() !== normExpected.toLowerCase()) {
        return {
          ok: false,
          reason: `CWD_FALLBACK_DETECTED: \u5B50\u4F1A\u8BDD\u5F53\u524D\u76EE\u5F55 (${normEffective}) \u5DF2\u504F\u79BB\u72EC\u7ACB\u5DE5\u4F5C\u533A (${normExpected})`
        };
      }
    } catch {
      return { ok: false, reason: `CWD_UNRESOLVABLE: \u65E0\u6CD5\u89E3\u6790\u5DE5\u4F5C\u76EE\u5F55 ${rawEffective}` };
    }
  }
  return { ok: true };
}
var DshSubagentDriver = class {
  id = "dsh";
  supportsSteer = true;
  getCtx;
  getEffectiveCwd;
  activeMeta = /* @__PURE__ */ new Map();
  constructor(getCtx, opts) {
    this.getCtx = getCtx;
    this.getEffectiveCwd = opts?.getEffectiveCwd;
  }
  /**
   * Installs continuable setup & pre-step boundary guard on childCtx / ctx.
   * Must be registered during plugin mount for cold-resume safety.
   */
  installSetupGuard(ctx, hostOnlyTools) {
    const activeMeta = this.activeMeta;
    const getEffectiveCwd = this.getEffectiveCwd;
    const disposers = [];
    if (typeof ctx.subagents?.registerContinuableSetup === "function") {
      ctx.subagents.registerContinuableSetup((childCtx) => {
        const child = childCtx.agent;
        if (!child) return;
        const meta = activeMeta.get(child.id);
        if (!meta) return;
        const denyTools = [...hostOnlyTools];
        if (meta.readOnly) {
          denyTools.push("write_file", "edit_file", "delete_file", "run_command", "bash", "shell");
        }
        const revokeTools = childCtx.tools.restrict({ deny: denyTools });
        const stopPreStep = childCtx.on("agent/pre-step", (payload, next) => {
          const target = payload?.agent ?? child;
          const check = verifyDshSubagentBoundary(target, meta, getEffectiveCwd);
          if (!check.ok) {
            meta.onCwdFallbackDetected?.(check.reason ?? "cwd guard rejected");
            return { kind: "reject" };
          }
          return next();
        });
        return () => {
          stopPreStep();
          revokeTools();
        };
      });
    }
    disposers.push(
      ctx.on("agent/pre-step", (payload, next) => {
        const agent = payload?.agent;
        if (agent) {
          const meta = activeMeta.get(agent.id);
          if (meta) {
            const check = verifyDshSubagentBoundary(agent, meta, getEffectiveCwd);
            if (!check.ok) {
              meta.onCwdFallbackDetected?.(check.reason ?? "cwd guard rejected");
              return { kind: "reject" };
            }
          }
        }
        return next();
      })
    );
    return () => {
      for (const d of disposers) d();
    };
  }
  async start(spec, signal) {
    const ctx = this.getCtx();
    if (!ctx.subagents?.startActivation) {
      throw new Error("DSH_SUBAGENTS_UNAVAILABLE: \u5BBF\u4E3B\u672A\u63D0\u4F9B ctx.subagents.startActivation");
    }
    const parent = spec.captainSessionId ? ctx.agents.get(spec.captainSessionId) : ctx.agents.list()[0];
    if (!parent) {
      throw new Error("DSH_CAPTAIN_NOT_FOUND: \u627E\u4E0D\u5230\u6D3B\u52A8\u7684\u4E3B\u6301\u4EBA\u4F1A\u8BDD");
    }
    const childId = spec.reservedSessionId ?? `dsh-w-${spec.attemptId}`;
    let guardRejection = null;
    const queue = [];
    let notifyQueue = null;
    let finished = false;
    const pushEvent = (ev) => {
      queue.push(ev);
      notifyQueue?.();
      notifyQueue = null;
    };
    this.activeMeta.set(childId, {
      attemptId: spec.attemptId,
      nodeId: spec.nodeId,
      realWorktreePath: spec.cwd,
      readOnly: spec.permission === "read-only",
      onCwdFallbackDetected: (reason) => {
        guardRejection = reason;
        pushEvent({ kind: "error", errorKind: "crash", message: reason });
      }
    });
    const offStream = ctx.on("agent/assistant-stream", (payload) => {
      if (payload?.agent?.id !== childId) return;
      if (payload.frame?.text) {
        pushEvent({ kind: "message_delta", text: payload.frame.text });
      }
    });
    const offSessionEv = ctx.on("session/event", (session, ev) => {
      if (session?.id !== childId) return;
      if (ev.type === "tool/call") {
        pushEvent({ kind: "tool_call", toolName: String(ev.data?.name ?? "tool") });
      } else if (ev.type === "tool/result") {
        pushEvent({ kind: "tool_result", toolName: String(ev.data?.name ?? "tool"), ok: true });
      }
    });
    const activation = await ctx.subagents.startActivation({
      provider: "spawn",
      label: `dsh-collab:${spec.nodeId}`,
      childId,
      request: {
        parent,
        cwd: spec.cwd,
        prompt: [{ type: "text", text: spec.promptText }],
        agentOptions: {
          provider: spec.route.provider,
          model: spec.route.model,
          ...spec.route.effort ? { reasoningEffort: ReasoningEffortId(spec.route.effort) } : {}
        }
      },
      signal,
      delivery: "caller"
    });
    void activation.result.then(() => {
      if (!guardRejection) {
        pushEvent({ kind: "turn_end", exitCode: 0, summary: "DSH subagent completed" });
      }
    }).catch((err) => {
      if (!guardRejection) {
        pushEvent({
          kind: "error",
          errorKind: "unknown",
          message: err instanceof Error ? err.message : String(err)
        });
      }
    }).finally(() => {
      finished = true;
      offStream();
      offSessionEv();
      this.activeMeta.delete(childId);
      notifyQueue?.();
    });
    const events = {
      async *[Symbol.asyncIterator]() {
        while (!finished || queue.length > 0) {
          if (queue.length > 0) {
            yield queue.shift();
            continue;
          }
          await new Promise((resolve4) => {
            notifyQueue = resolve4;
          });
        }
      }
    };
    return {
      sessionId: activation.childId,
      events,
      async interrupt() {
        activation.dispose?.();
      },
      async dispose() {
        activation.dispose?.();
        offStream();
        offSessionEv();
      }
    };
  }
};

// src/runtime/collab-service.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { join as join9 } from "node:path";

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
function inferModelFamily(modelId, providerId = "") {
  const s = `${providerId} ${modelId}`.toLowerCase();
  if (s.includes("deepseek")) return "deepseek";
  if (s.includes("claude") || s.includes("sonnet") || s.includes("opus") || s.includes("haiku") || s.includes("fable")) {
    return "anthropic";
  }
  if (s.includes("gpt") || s.includes("codex") || /\bo[134]\b/.test(s)) return "openai";
  if (s.includes("gemini") || s.includes("agy")) return "google";
  if (s.includes("glm")) return "zhipu";
  if (s.includes("kimi") || s.includes("moonshot")) return "moonshot";
  if (s.includes("grok")) return "xai";
  if (s.includes("qwen")) return "alibaba";
  return "unknown";
}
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
  active: ["ready", "verifying", "waiting_quota", "waiting_human", "failed", "cancelled"],
  waiting_quota: ["ready", "active", "waiting_human", "cancelled"],
  verifying: ["ready", "merging", "active", "waiting_human", "failed", "cancelled"],
  merging: ["ready", "succeeded", "waiting_human", "failed", "cancelled"],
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
  resolver;
  constructor(resolver) {
    this.resolver = resolver;
  }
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
    const dynamic = this.resolver?.(spec);
    const queue = this.behaviors.get(spec.nodeId);
    const behavior = dynamic ?? (queue && queue.length > 0 ? queue.shift() : this.defaultBehavior);
    let aborted = false;
    const steeredMessages = [];
    const events = {
      async *[Symbol.asyncIterator]() {
        const delay = behavior.delayMs ?? 10;
        if (delay > 0) {
          await new Promise((resolve4) => {
            const timer = setTimeout(resolve4, delay);
            signal.addEventListener("abort", () => {
              clearTimeout(timer);
              aborted = true;
              resolve4();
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
import { appendFile, mkdir as mkdir2, open, readFile as readFile2, rename } from "node:fs/promises";
import { dirname as dirname2, join as join5 } from "node:path";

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
function assembleHandoffBundle(input) {
  const { node, previousAttempt, progressNotes, gitStatusSummary, diffStatSummary, recentTurnsSummary, failureDetail } = input;
  const raw = [
    `# \u63A5\u624B\u4EA4\u63A5\u5305 \u2014 \u6B65\u9AA4\u300C${node.title}\u300D(${node.id})`,
    "",
    "## 1. \u539F\u4EFB\u52A1\u76EE\u6807\u4E0E\u5199\u5165\u8FB9\u754C",
    node.brief,
    "",
    `- \u5141\u8BB8\u4FEE\u6539\u8303\u56F4\uFF1A${node.writeScope.join(", ") || "**"}`,
    `- \u6743\u9650\u6863\u4F4D\uFF1A${node.permission}`,
    "",
    "## 2. \u4E0A\u4E00\u6B21\u5C1D\u8BD5\u5931\u8D25\u539F\u56E0",
    `- \u6267\u884C\u8005\uFF1A${previousAttempt.route.agent} (${previousAttempt.route.provider}/${previousAttempt.route.model})`,
    `- \u9519\u8BEF\u5206\u7C7B\uFF1A${previousAttempt.errorKind ?? "unknown"}`,
    `- \u8BE6\u60C5\uFF1A${failureDetail || previousAttempt.errorMessage || "\u65E0"}`,
    "",
    "## 3. \u5DE5\u4F5C\u533A\u8FDB\u5EA6\u7B14\u8BB0 (.collab-node/progress.md)",
    progressNotes.trim() || "\uFF08\u6682\u65E0\u8FDB\u5EA6\u7B14\u8BB0\uFF09",
    "",
    "## 4. \u5F53\u524D\u5DE5\u4F5C\u533A\u6587\u4EF6\u72B6\u6001\u4E0E\u6539\u52A8\u7EDF\u8BA1",
    "```text",
    gitStatusSummary.trim() || "(clean)",
    "---",
    diffStatSummary.trim() || "(no diff)",
    "```",
    "",
    "## 5. \u6700\u8FD1\u64CD\u4F5C\u6458\u8981",
    recentTurnsSummary.trim() || "\uFF08\u65E0\u5386\u53F2\u8BB0\u5F55\uFF09",
    "",
    "\u8BF7\u76F4\u63A5\u4ECE\u5F53\u524D\u72EC\u7ACB\u5DE5\u4F5C\u533A\u7684\u6587\u4EF6\u73B0\u72B6\u7EE7\u7EED\u5B8C\u6210\u5269\u4F59\u5DE5\u4F5C\uFF0C\u5E76\u5728 `.collab-node/handoff.json` \u5199\u51FA\u4F60\u7684\u4EA4\u4ED8\u7ED3\u679C\u3002",
    ""
  ].join("\n");
  return redactSecrets(raw, input.secrets ?? []);
}

// src/runtime/event-store.ts
var atomicTmpSeq = 0;
async function atomicWriteFile(filePath, content) {
  await mkdir2(dirname2(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${++atomicTmpSeq}.tmp`;
  const fh = await open(tmpPath, "w");
  try {
    await fh.writeFile(content, "utf8");
    await fh.sync();
  } finally {
    await fh.close();
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await rename(tmpPath, filePath);
      return;
    } catch (err) {
      const code = err.code;
      if ((code === "EPERM" || code === "EACCES") && attempt < 4) {
        await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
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
    case "breaker.updated": {
      const groupId = ev.payload.groupId;
      const breaker = ev.payload.breaker;
      return {
        ...next,
        breakers: { ...next.breakers ?? {}, [groupId]: breaker }
      };
    }
    case "run.spend_updated": {
      const totalEstimatedSpendUsd = typeof ev.payload.totalEstimatedSpendUsd === "number" ? ev.payload.totalEstimatedSpendUsd : next.totalEstimatedSpendUsd;
      return { ...next, totalEstimatedSpendUsd };
    }
    case "node.steer_queued": {
      const nodeId = ev.payload.nodeId;
      const text = ev.payload.text;
      const prevList = next.pendingSteers?.[nodeId] ?? [];
      return {
        ...next,
        pendingSteers: { ...next.pendingSteers ?? {}, [nodeId]: [...prevList, text] }
      };
    }
    case "notice.queued": {
      const noticeId = ev.payload.noticeId;
      const text = ev.payload.text;
      return {
        ...next,
        pendingNotices: {
          ...next.pendingNotices ?? {},
          [noticeId]: { noticeId, text, createdAt: ev.timestamp }
        }
      };
    }
    case "notice.delivered": {
      const noticeId = ev.payload.noticeId;
      if (!next.pendingNotices?.[noticeId]) return next;
      const rest = { ...next.pendingNotices };
      delete rest[noticeId];
      return { ...next, pendingNotices: rest };
    }
    case "attempt.intent_spawn":
    case "git.intent_publish":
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
  transcriptBytes = /* @__PURE__ */ new Map();
  lastSeq = 0;
  cachedState = null;
  secrets = [];
  constructor(runDir) {
    this.runDir = runDir;
    this.eventsPath = join5(runDir, "events.jsonl");
    this.statePath = join5(runDir, "state.json");
    this.transcriptsDir = join5(runDir, "transcripts");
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
      await mkdir2(this.runDir, { recursive: true });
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
      await mkdir2(this.transcriptsDir, { recursive: true });
      const file = join5(this.transcriptsDir, `${attemptId}.jsonl`);
      let offset = this.transcriptOffsets.get(attemptId);
      let currentBytes = this.transcriptBytes.get(attemptId);
      if (offset === void 0 || currentBytes === void 0) {
        const existing = await readFile2(file, "utf8").catch(() => "");
        offset = existing === "" ? 0 : existing.split("\n").filter((l) => l.length > 0).length;
        currentBytes = existing !== "" ? Buffer.byteLength(existing, "utf8") : 0;
        this.transcriptBytes.set(attemptId, currentBytes);
      }
      if (currentBytes >= maxBytes) {
        result = { ...item, attemptId, offset };
        return;
      }
      const record = {
        ...item,
        attemptId,
        offset,
        text: redactSecrets(item.text, this.secrets)
      };
      const serialized = JSON.stringify(record) + "\n";
      const deltaBytes = Buffer.byteLength(serialized, "utf8");
      await appendFile(file, serialized, "utf8");
      this.transcriptOffsets.set(attemptId, offset + 1);
      this.transcriptBytes.set(attemptId, currentBytes + deltaBytes);
      result = record;
    });
    this.transcriptQueues.set(attemptId, next.catch(() => {
    }));
    await next;
    return result;
  }
  async readTranscript(attemptId, sinceOffset = 0) {
    const file = join5(this.transcriptsDir, `${attemptId}.jsonl`);
    const raw = await readFile2(file, "utf8").catch(() => "");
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
    const rawEvents = await readFile2(this.eventsPath, "utf8").catch(() => "");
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
      const checkpointRaw = await readFile2(this.statePath, "utf8").catch(() => "");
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

// src/runtime/orchestrator.ts
import { execFile as execFile5 } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile as readFile4 } from "node:fs/promises";
import { join as join8 } from "node:path";
import { promisify as promisify5 } from "node:util";

// src/runtime/verify.ts
import { execFile as execFile3 } from "node:child_process";
import { existsSync as existsSync7 } from "node:fs";
import { join as join6 } from "node:path";
import { promisify as promisify3 } from "node:util";
var execFileAsync3 = promisify3(execFile3);
function globToRegex(pattern) {
  const norm = pattern.replace(/\\/g, "/");
  let re = "^";
  for (let i = 0; i < norm.length; i++) {
    const c = norm[i];
    if (c === "*" && norm[i + 1] === "*") {
      if (norm[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (c === "*") {
      re += "[^/]*";
    } else if (c === "?") {
      re += "[^/]";
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  re += "$";
  return new RegExp(re, process.platform === "win32" ? "i" : "");
}
function detectProtectedPathDrift(changes, protectedPaths) {
  if (protectedPaths.length === 0 || changes.length === 0) return [];
  const matchers = protectedPaths.map((p) => globToRegex(p));
  const drifted = /* @__PURE__ */ new Set();
  for (const ch of changes) {
    const candidates = [ch.path.replace(/\\/g, "/")];
    if (ch.oldPath) candidates.push(ch.oldPath.replace(/\\/g, "/"));
    for (const candidate of candidates) {
      if (matchers.some((m) => m.test(candidate))) {
        drifted.add(candidate);
      }
    }
  }
  return [...drifted];
}
async function runVerificationCommand(cwd, spec) {
  let cmd = spec.cmd;
  let args = [...spec.args];
  if (process.platform === "win32") {
    const candidateCmd = existsSync7(join6(cwd, "node_modules", ".bin", `${cmd}.cmd`)) ? join6(cwd, "node_modules", ".bin", `${cmd}.cmd`) : cmd;
    if (/\.cmd$/i.test(candidateCmd) && existsSync7(candidateCmd)) {
      const resolved = resolveShimCommand(candidateCmd);
      cmd = resolved.cmd;
      args = [...resolved.baseArgs, ...args];
    } else if (cmd === "npm" || cmd === "npx") {
      const npmShim = join6(process.env.APPDATA ?? "", "npm", `${cmd}.cmd`);
      const programNpm = join6(process.execPath, "..", `${cmd}.cmd`);
      const found = existsSync7(programNpm) ? programNpm : existsSync7(npmShim) ? npmShim : null;
      if (found) {
        const resolved = resolveShimCommand(found);
        cmd = resolved.cmd;
        args = [...resolved.baseArgs, ...args];
      }
    }
  }
  const timeoutMs = (spec.timeoutSec ?? 900) * 1e3;
  const expectedExit = spec.expectExit ?? 0;
  try {
    const { stdout, stderr } = await execFileAsync3(cmd, args, {
      cwd,
      env: buildMinimalEnv(),
      // stripped env, zero API secrets
      shell: false,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024
    });
    return {
      cmd: spec.cmd,
      args: spec.args,
      passed: expectedExit === 0,
      exitCode: 0,
      stdout: stdout.slice(0, 16e3),
      stderr: stderr.slice(0, 16e3),
      timedOut: false
    };
  } catch (err) {
    const e = err;
    const exitCode = typeof e.code === "number" ? e.code : 1;
    const timedOut = Boolean(e.killed);
    return {
      cmd: spec.cmd,
      args: spec.args,
      passed: !timedOut && exitCode === expectedExit,
      exitCode,
      stdout: (e.stdout ?? "").slice(0, 16e3),
      stderr: ((e.stderr ?? "") || (e.message ?? "")).slice(0, 16e3),
      timedOut
    };
  }
}

// src/runtime/worktree.ts
import { execFile as execFile4 } from "node:child_process";
import { existsSync as existsSync8 } from "node:fs";
import { lstat, mkdir as mkdir3, readdir, readFile as readFile3, realpath as realpath2, rm as rm2, writeFile as writeFile2 } from "node:fs/promises";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname3, join as join7, relative, resolve as resolve2, sep } from "node:path";
import { promisify as promisify4 } from "node:util";
var execFileAsync4 = promisify4(execFile4);
async function git(cwd, args) {
  const { stdout } = await execFileAsync4("git", ["--no-optional-locks", "-C", cwd, ...args], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024
  });
  return stdout;
}
async function isGitRepository(dir) {
  try {
    await git(dir, ["rev-parse", "--is-inside-work-tree"]);
    return true;
  } catch {
    return false;
  }
}
async function ensureInfoExclude(repoPath) {
  const excludeRel = (await git(repoPath, ["rev-parse", "--git-path", "info/exclude"])).trim();
  const excludePath = resolve2(repoPath, excludeRel);
  await mkdir3(dirname3(excludePath), { recursive: true });
  const existing = await readFile3(excludePath, "utf8").catch(() => "");
  const lines = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const additions = [];
  if (!lines.has(".collab-node/")) additions.push(".collab-node/");
  if (!lines.has(".collab/")) additions.push(".collab/");
  if (additions.length > 0) {
    const sepChar = existing === "" || existing.endsWith("\n") ? "" : "\n";
    await writeFile2(excludePath, existing + sepChar + additions.join("\n") + "\n", "utf8");
  }
}
async function getRepoStatusPorcelain(repoPath) {
  return git(repoPath, ["status", "--porcelain=v2", "-z"]);
}
async function initializeIntegrationBranch(input) {
  const status = await getRepoStatusPorcelain(input.repoPath);
  const headOid = (await git(input.repoPath, ["rev-parse", "HEAD"])).trim();
  if (status.trim() !== "") {
    const policy = input.dirtyPolicy;
    if (!policy) {
      throw new Error("DIRTY_WORKSPACE: \u5DE5\u4F5C\u533A\u6709\u672A\u63D0\u4EA4\u6539\u52A8\uFF0C\u8BF7\u9009\u62E9 \u5148\u63D0\u4EA4 / \u5148\u6682\u5B58 / \u5E26\u5165\u96C6\u6210\u5206\u652F");
    }
    if (policy === "stash") {
      await git(input.repoPath, ["stash", "push", "-u", "-m", `dsh-collab auto-stash before ${input.integrationBranch}`]);
    } else if (policy === "commit") {
      await git(input.repoPath, ["add", "-A"]);
      await git(input.repoPath, ["commit", "-m", `chore: snapshot before ${input.integrationBranch}`]);
    } else if (policy === "bring-along") {
      const tempIdx = join7(input.repoPath, ".git", `dsh-collab-tmp-idx-${Date.now()}`);
      try {
        const env = { ...process.env, GIT_INDEX_FILE: tempIdx };
        await execFileAsync4("git", ["--no-optional-locks", "-C", input.repoPath, "read-tree", headOid], { env, windowsHide: true });
        await execFileAsync4("git", ["--no-optional-locks", "-C", input.repoPath, "add", "-A"], { env, windowsHide: true });
        const treeOid = (await execFileAsync4("git", ["--no-optional-locks", "-C", input.repoPath, "write-tree"], { env, windowsHide: true })).stdout.trim();
        const commitOid = (await execFileAsync4(
          "git",
          ["--no-optional-locks", "-C", input.repoPath, "commit-tree", treeOid, "-p", headOid, "-m", "chore(collab): snapshot dirty working tree"],
          { windowsHide: true }
        )).stdout.trim();
        await git(input.repoPath, ["update-ref", `refs/heads/${input.integrationBranch}`, commitOid]);
        return { baseOid: commitOid, broughtAlongDirty: true };
      } finally {
        await rm2(tempIdx, { force: true }).catch(() => {
        });
      }
    }
  }
  const finalHead = (await git(input.repoPath, ["rev-parse", "HEAD"])).trim();
  await git(input.repoPath, ["update-ref", `refs/heads/${input.integrationBranch}`, finalHead]);
  return { baseOid: finalHead, broughtAlongDirty: false };
}
async function isBranchCheckedOutAnywhere(repoPath, branchName) {
  const out = await git(repoPath, ["worktree", "list", "--porcelain"]);
  const targetRef = `refs/heads/${branchName}`;
  return out.split(/\r?\n/).some((line) => line.trim() === `branch ${targetRef}`);
}
async function provisionStepWorktree(input) {
  const trackedCollabNode = await git(input.repoPath, ["ls-tree", "-r", "--name-only", input.baseOid, "--", ".collab-node"]).catch(() => "");
  if (trackedCollabNode.trim() !== "") {
    throw new Error("RESERVED_PATH_TRACKED: \u4ED3\u5E93\u5DF2\u8DDF\u8E2A\u4FDD\u7559\u76EE\u5F55 .collab-node/\uFF0C\u8BF7\u5148\u6E05\u7406\u540E\u518D\u8FD0\u884C\u534F\u4F5C");
  }
  await ensureInfoExclude(input.repoPath);
  const root = input.worktreesRoot ?? join7(homedir2(), ".dsh-collab", "worktrees");
  const wtPath = join7(root, input.runId, input.attemptId);
  await mkdir3(dirname3(wtPath), { recursive: true });
  const attemptBranch = `collab-tmp/${input.runId}/${input.attemptId}`;
  await git(input.repoPath, ["worktree", "add", "-B", attemptBranch, wtPath, input.baseOid]);
  const realWorktreePath = await realpath2(wtPath);
  const collabNodeDir = join7(realWorktreePath, ".collab-node");
  await mkdir3(collabNodeDir, { recursive: true });
  const sentinelPath = join7(collabNodeDir, "worktree-sentinel.json");
  await writeFile2(
    sentinelPath,
    JSON.stringify({
      runId: input.runId,
      nodeId: input.nodeId,
      attemptId: input.attemptId,
      realWorktreePath,
      baseOid: input.baseOid
    }),
    "utf8"
  );
  await writeFile2(join7(collabNodeDir, "brief.md"), input.briefMarkdown, "utf8");
  await writeFile2(
    join7(collabNodeDir, "baseline-manifest.json"),
    JSON.stringify({ baseOid: input.baseOid, generatedAt: (/* @__PURE__ */ new Date()).toISOString() }),
    "utf8"
  );
  return {
    worktreePath: wtPath,
    realWorktreePath,
    attemptBranch,
    sentinelPath
  };
}
async function findEscapingLinks(realWorktreePath) {
  const escapes = [];
  const rootNorm = await realpath2(realWorktreePath);
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const full = join7(dir, entry.name);
      const st = await lstat(full);
      if (st.isSymbolicLink()) {
        const target = await realpath2(full).catch(() => null);
        if (!target) {
          escapes.push(relative(rootNorm, full));
          continue;
        }
        const rel = relative(rootNorm, target);
        if (rel === ".." || rel.startsWith(`..${sep}`)) {
          escapes.push(relative(rootNorm, full));
        }
      } else if (entry.isDirectory()) {
        await walk(full);
      }
    }
  }
  await walk(rootNorm);
  return escapes;
}
async function collectWorktreeChanges(worktreePath) {
  const out = await git(worktreePath, ["status", "--porcelain=v1", "-z", "-uall"]);
  const tokens = out.split("\0").filter((t) => t.length > 0);
  const changes = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const code = tok.slice(0, 2);
    const path = tok.slice(3);
    if (code.startsWith("R") || code.startsWith("C")) {
      const oldPath = tokens[i + 1];
      i += 1;
      changes.push({ path, oldPath, status: "renamed" });
    } else if (code === "??") {
      changes.push({ path, status: "untracked" });
    } else if (code.includes("D")) {
      changes.push({ path, status: "deleted" });
    } else if (code.includes("A")) {
      changes.push({ path, status: "added" });
    } else {
      changes.push({ path, status: "modified" });
    }
  }
  return changes;
}
async function commitWorktreeCandidate(input) {
  const escapes = await findEscapingLinks(input.worktreePath);
  if (escapes.length > 0) {
    throw new Error(`LINK_ESCAPE_REJECTED: \u68C0\u6D4B\u5230\u8D8A\u754C\u7B26\u53F7\u94FE\u63A5\u6216\u76EE\u5F55\u8054\u63A5: ${escapes.join(", ")}`);
  }
  await git(input.worktreePath, ["add", "-A"]);
  await git(input.worktreePath, ["reset", "-q", "--", ".collab-node"]).catch(() => {
  });
  const stagedCheck = await git(input.worktreePath, ["diff", "--cached", "--name-only", "--", ".collab-node"]).catch(() => "");
  if (stagedCheck.trim() !== "") {
    throw new Error("RESERVED_PATH_STAGED: .collab-node/** \u7981\u6B62\u8FDB\u5165\u63D0\u4EA4");
  }
  const changes = await collectWorktreeChanges(input.worktreePath);
  const filteredChanges = changes.filter((c) => !c.path.replace(/\\/g, "/").startsWith(".collab-node/"));
  const hasStaged = (await git(input.worktreePath, ["diff", "--cached", "--name-only"])).trim() !== "";
  if (hasStaged) {
    await git(input.worktreePath, ["commit", "-m", `collab(${input.nodeId}): attempt ${input.attemptId}`]);
  }
  const candidateOid = (await git(input.worktreePath, ["rev-parse", "HEAD"])).trim();
  return { candidateOid, changes: filteredChanges };
}
async function mergeVerifyAndPublishCAS(input) {
  const refName = `refs/heads/${input.integrationBranch}`;
  if (await isBranchCheckedOutAnywhere(input.repoPath, input.integrationBranch)) {
    throw new Error(`BRANCH_CHECKED_OUT: \u96C6\u6210\u5206\u652F ${input.integrationBranch} \u5F53\u524D\u6B63\u88AB\u67D0\u4E2A\u5DE5\u4F5C\u533A\u68C0\u51FA\uFF0C\u62D2\u7EDD\u5728\u5176\u80CC\u540E\u79FB\u52A8\u5F15\u7528`);
  }
  const root = input.worktreesRoot ?? join7(homedir2(), ".dsh-collab", "worktrees");
  const detachedPath = join7(root, input.runId, "_integrate");
  if (existsSync8(detachedPath)) {
    await git(input.repoPath, ["worktree", "remove", "--force", detachedPath]).catch(() => {
    });
    await rm2(detachedPath, { recursive: true, force: true }).catch(() => {
    });
  }
  await mkdir3(dirname3(detachedPath), { recursive: true });
  await git(input.repoPath, ["worktree", "add", "--detach", detachedPath, input.expectedOldOid]);
  try {
    try {
      await git(detachedPath, ["merge", "--no-ff", "--no-edit", input.candidateOid]);
    } catch (err) {
      await git(detachedPath, ["merge", "--abort"]).catch(() => {
      });
      throw new Error(`MERGE_CONFLICT: \u5408\u5E76\u8FDB\u96C6\u6210\u5206\u652F\u5931\u8D25`, { cause: err });
    }
    const verifyRes = await input.verifyMergedTree(detachedPath);
    if (!verifyRes.passed) {
      throw new Error(`POST_MERGE_VERIFY_FAILED: ${verifyRes.summary}`);
    }
    const newTipOid = (await git(detachedPath, ["rev-parse", "HEAD"])).trim();
    await git(input.repoPath, ["update-ref", refName, newTipOid, input.expectedOldOid]);
    return { publishedOid: newTipOid };
  } finally {
    await git(input.repoPath, ["worktree", "remove", "--force", detachedPath]).catch(() => {
    });
    await rm2(detachedPath, { recursive: true, force: true }).catch(() => {
    });
  }
}
async function removeStepWorktree(repoPath, wt) {
  await git(repoPath, ["worktree", "remove", "--force", wt.worktreePath]).catch(() => {
  });
  await rm2(wt.worktreePath, { recursive: true, force: true }).catch(() => {
  });
  await git(repoPath, ["branch", "-D", wt.attemptBranch]).catch(() => {
  });
}

// src/runtime/orchestrator.ts
var execFileAsync5 = promisify5(execFile5);
function resolveQuotaGroup(route, catalog) {
  const entry = catalog.find(
    (c) => c.agent === route.agent && c.provider === route.provider && c.model === route.model
  );
  return entry?.quotaGroup ?? `${route.agent}:${route.provider}`;
}
function pickCrossFamilyReviewer(workerRoute, catalog, preferred, requireDifferentFamily = true) {
  if (preferred) return preferred;
  const workerEntry = catalog.find(
    (c) => c.agent === workerRoute.agent && c.provider === workerRoute.provider && c.model === workerRoute.model
  );
  const workerFamily = workerEntry?.family;
  const other = catalog.find(
    (c) => c.credentialReady && (!requireDifferentFamily || c.family !== workerFamily)
  );
  return other ? { agent: other.agent, provider: other.provider, model: other.model, effort: other.defaultEffort } : workerRoute;
}
async function defaultCrossFamilyReview(orch, input) {
  if (orch.reviewRunner) {
    return orch.reviewRunner(input);
  }
  const reviewerDriver = orch.getDriver(input.reviewerRoute.agent);
  if (!reviewerDriver) {
    return { approved: true, summary: "\u65E0\u53EF\u7528\u8DE8\u5BB6\u5BA1\u67E5\u5668\uFF0C\u9ED8\u8BA4\u653E\u884C" };
  }
  const ctrl = new AbortController();
  let outputText = "";
  let hadError = false;
  try {
    const session = await reviewerDriver.start(
      {
        attemptId: `rev-${randomUUID().slice(0, 8)}`,
        runId: input.runId,
        nodeId: input.node.id,
        route: input.reviewerRoute,
        cwd: input.cwd,
        permission: "read-only",
        briefPath: join8(input.cwd, ".collab-node", "review-brief.md"),
        promptText: [
          `\u8BF7\u4F5C\u4E3A\u72EC\u7ACB\u53EA\u8BFB\u4EE3\u7801\u5BA1\u67E5\u5458\u5BA1\u67E5\u6B65\u9AA4\u300C${input.node.title}\u300D\u7684\u6539\u52A8\u3002`,
          `\u539F\u8981\u6C42\uFF1A${input.node.brief}`,
          `\u6539\u52A8\u5217\u8868\uFF1A
${input.changesSummary}`,
          "\u82E5\u5B8C\u5168\u6EE1\u8DB3\u8981\u6C42\uFF0C\u9996\u884C\u8F93\u51FA `REVIEW_PASS`\uFF1B\u82E5\u5B58\u5728\u7F3A\u9677\uFF0C\u9996\u884C\u8F93\u51FA `REVIEW_REJECT` \u5E76\u5217\u51FA\u5FC5\u987B\u4FEE\u590D\u9879\u3002"
        ].join("\n\n"),
        captainSessionId: "review"
      },
      ctrl.signal
    );
    for await (const ev of session.events) {
      if (ev.kind === "message_delta") outputText += ev.text;
      if (ev.kind === "error") hadError = true;
    }
  } catch (err) {
    return { approved: true, summary: `\u5BA1\u67E5\u6267\u884C\u5F02\u5E38\u653E\u884C: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (hadError) {
    return { approved: true, summary: "\u5BA1\u67E5\u5668\u62A5\u9519\uFF0C\u6309\u9ED8\u8BA4\u7B56\u7565\u653E\u884C" };
  }
  const upper = outputText.toUpperCase();
  if (upper.includes("REVIEW_REJECT")) {
    return { approved: false, summary: outputText.trim() || "\u5BA1\u67E5\u672A\u901A\u8FC7\uFF0C\u8BF7\u6839\u636E\u5BA1\u67E5\u610F\u89C1\u4FEE\u6B63" };
  }
  return { approved: true, summary: outputText.trim() || "\u5BA1\u67E5\u901A\u8FC7" };
}
async function ensureGitIntegrationInitialized(orch, rec) {
  const isGit = rec.isGitRepo;
  if (!isGit) return { isGit: false };
  if (rec.state.integrationTipOid) return { isGit: true, tipOid: rec.state.integrationTipOid };
  const init = await initializeIntegrationBranch({
    repoPath: rec.state.workspacePath,
    integrationBranch: rec.state.integrationBranch,
    dirtyPolicy: "bring-along"
  });
  await orch.appendAndBroadcast(rec, "git.published", {
    nodeId: "__init__",
    candidateOid: init.baseOid,
    broughtAlongDirty: init.broughtAlongDirty
  });
  return { isGit: true, tipOid: init.baseOid };
}
async function markDownstreamBlocked(orch, rec, failedNodeId) {
  const blockedIds = computeDownstreamBlockedIds(failedNodeId, rec.state.plan.nodes, rec.state.nodes);
  for (const bId of blockedIds) {
    const bNode = transitionNodeStatus({ ...rec.state.nodes[bId], blockedBy: [failedNodeId] }, "blocked");
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId: bId, nodeState: bNode });
  }
}
async function executeResilientNode(orch, rec, nodeId, lockNodeFn, kickDriveRun) {
  const planNode = rec.state.plan.nodes.find((n) => n.id === nodeId);
  const nodeRt = rec.state.nodes[nodeId];
  if (!planNode || !nodeRt || nodeRt.status !== "ready") return;
  const catalog = orch.getCatalog();
  const groupId = resolveQuotaGroup(nodeRt.assignment, catalog);
  const currentBreaker = rec.state.breakers?.[groupId] ?? createInitialBreaker(groupId);
  const nowMs = orch.now?.() ?? Date.now();
  const breakerDecision = canAttemptOnBreaker(currentBreaker, nodeId, nowMs);
  if (breakerDecision.nextBreaker !== currentBreaker) {
    await orch.appendAndBroadcast(rec, "breaker.updated", {
      groupId,
      breaker: breakerDecision.nextBreaker
    });
  }
  if (!breakerDecision.allowed) {
    const waitMs = Math.max(25, Math.min((breakerDecision.waitUntilMs ?? nowMs + 6e4) - nowMs, 6e4));
    const waitingNode = transitionNodeStatus(
      {
        ...rec.state.nodes[nodeId],
        quotaWaitUntil: new Date(nowMs + waitMs).toISOString(),
        quotaWaitSource: "breaker",
        waitingReason: `\u8D26\u53F7\u7EC4 ${groupId} \u65AD\u8DEF\u5668\u5904\u4E8E\u7194\u65AD\u72B6\u6001\uFF0C\u7B49\u5F85\u63A2\u6D4B\u7A97\u53E3`
      },
      "waiting_quota"
    );
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: waitingNode });
    const delay = Math.max(10, Math.round(waitMs * (orch.quotaWaitScale ?? 1)));
    orch.scheduleWakeup(rec.state.runId, delay, async () => {
      const latest = rec.state.nodes[nodeId];
      if (!latest || latest.status !== "waiting_quota") return;
      const resumed = transitionNodeStatus({ ...latest, quotaWaitUntil: void 0, waitingReason: void 0 }, "ready");
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: resumed });
      await kickDriveRun();
    });
    return;
  }
  const attemptId = `att-${randomUUID().slice(0, 8)}`;
  const opId = `op-${randomUUID().slice(0, 8)}`;
  const locked = lockNodeFn(rec.state.nodes[nodeId], rec.state.nodes[nodeId].version, attemptId);
  await orch.appendAndBroadcast(rec, "node.locked_for_attempt", { nodeId, nodeState: locked }, { attemptId });
  const isFallbackAttempt = locked.swappedFromInitial;
  await orch.appendAndBroadcast(
    rec,
    "attempt.intent_spawn",
    { nodeId, attemptId, route: locked.assignment },
    { attemptId, operationId: opId }
  );
  const isGit = rec.isGitRepo;
  let wt;
  let workerCwd = rec.state.workspacePath;
  const extraSteers = rec.state.pendingSteers?.[nodeId] ?? [];
  const handoffNotes = [...locked.pendingHandoffNotes ?? [], ...extraSteers];
  const promptText = handoffNotes.length > 0 ? `${planNode.brief}

---
### \u8865\u5145\u4E0E\u63A5\u529B\u4E0A\u4E0B\u6587
${handoffNotes.join("\n")}` : planNode.brief;
  if (isGit && planNode.permission === "workspace-write") {
    const init = await ensureGitIntegrationInitialized(orch, rec);
    if (init.tipOid) {
      wt = await provisionStepWorktree({
        repoPath: rec.state.workspacePath,
        runId: rec.state.runId,
        nodeId,
        attemptId,
        baseOid: init.tipOid,
        briefMarkdown: promptText,
        worktreesRoot: orch.worktreesRoot
      });
      workerCwd = wt.realWorktreePath;
    }
  }
  const attempt = {
    id: attemptId,
    nodeId,
    attemptNumber: locked.attemptsUsed,
    route: locked.assignment,
    status: "running",
    isFallback: isFallbackAttempt,
    worktreePath: wt?.realWorktreePath,
    startedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await orch.appendAndBroadcast(rec, "attempt.started", { attempt }, { attemptId });
  const driver = orch.getDriver(locked.assignment.agent);
  if (!driver) {
    await handleAttemptFailure(
      orch,
      rec,
      planNode,
      attempt,
      {
        errorKind: "model_unavailable",
        errorMessage: `Driver "${locked.assignment.agent}" is not registered`,
        wt
      },
      kickDriveRun
    );
    return;
  }
  const startedMs = Date.now();
  let currentPrompt = promptText;
  let reviewRound = locked.reviewRoundsUsed;
  let totalAttemptCost = 0;
  try {
    while (true) {
      let failed = false;
      let errorMsg = "";
      let exitCode;
      let spendUsd = 0;
      let summary = "";
      try {
        const abortCtrl = new AbortController();
        const session = await driver.start(
          {
            attemptId,
            runId: rec.state.runId,
            nodeId,
            route: locked.assignment,
            cwd: workerCwd,
            permission: planNode.permission,
            briefPath: wt ? join8(wt.realWorktreePath, ".collab-node", "brief.md") : join8(rec.state.workspacePath, orch.stateDirName, "runs", rec.state.runId, `${nodeId}.brief.md`),
            promptText: currentPrompt,
            captainSessionId: rec.state.captainSessionId
          },
          abortCtrl.signal
        );
        orch.registerSession(attemptId, session, abortCtrl);
        for await (const ev of session.events) {
          if (ev.kind === "error") {
            failed = true;
            errorMsg = ev.message;
          } else if (ev.kind === "turn_end") {
            exitCode = ev.exitCode;
            if (ev.summary) summary = ev.summary;
            if (ev.exitCode !== 0 && !failed) {
              failed = true;
              errorMsg = ev.summary ?? `\u8FDB\u7A0B\u975E\u96F6\u9000\u51FA (${ev.exitCode})`;
            }
          } else if (ev.kind === "usage") {
            spendUsd += ev.estimatedCostUsd ?? 0;
          } else if (ev.kind === "message_delta" && !summary) {
            summary = ev.text.slice(0, 200);
          }
          const text = ev.kind === "message_delta" || ev.kind === "thinking_delta" ? ev.text : ev.kind === "tool_call" ? `${ev.toolName} ${ev.argsSummary ?? ""}`.trim() : ev.kind === "tool_result" ? `${ev.toolName}: ${ev.ok ? "ok" : "fail"} ${ev.summary ?? ""}`.trim() : ev.kind === "file_change" ? `${ev.op} ${ev.path}` : ev.kind === "error" ? ev.message : ev.kind === "turn_end" ? ev.summary ?? `exit ${ev.exitCode}` : `tokens=${ev.inputTokens}/${ev.outputTokens}`;
          const item = await rec.store.appendTranscript(attemptId, {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            kind: ev.kind === "usage" || ev.kind === "turn_end" ? "status" : ev.kind,
            text
          });
          orch.emitStream({
            channel: "transcript",
            runId: rec.state.runId,
            attemptId,
            offset: item.offset,
            data: item
          });
        }
      } catch (err) {
        failed = true;
        errorMsg = err instanceof Error ? err.message : String(err);
      } finally {
        orch.unregisterSession(attemptId);
      }
      totalAttemptCost += spendUsd;
      if (failed) {
        const classified = classifyError(errorMsg, exitCode);
        await handleAttemptFailure(
          orch,
          rec,
          planNode,
          { ...attempt, headline: summary },
          {
            errorKind: classified,
            errorMessage: errorMsg,
            spendUsd: totalAttemptCost,
            wt,
            durationMs: Date.now() - startedMs
          },
          kickDriveRun
        );
        return;
      }
      if (breakerDecision.asProbe) {
        const closed = closeBreakerOnProbeSuccess(rec.state.breakers?.[groupId] ?? currentBreaker);
        await orch.appendAndBroadcast(rec, "breaker.updated", { groupId, breaker: closed });
      }
      const verifyingNode = transitionNodeStatus(
        { ...rec.state.nodes[nodeId], lastSummary: summary || void 0 },
        "verifying"
      );
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: verifyingNode });
      let candidateOid = "";
      let changesSummary = "\uFF08\u65E0 Git \u53D8\u66F4\u6216\u53EA\u8BFB\u4EFB\u52A1\uFF09";
      if (wt) {
        const committed = await commitWorktreeCandidate({
          worktreePath: wt.realWorktreePath,
          nodeId,
          attemptId
        });
        candidateOid = committed.candidateOid;
        changesSummary = committed.changes.map((c) => `${c.status}: ${c.path}`).join("\n") || "\uFF08\u65E0\u5DE5\u4F5C\u533A\u6587\u4EF6\u53D8\u66F4\uFF09";
        const drifted = detectProtectedPathDrift(committed.changes, rec.state.plan.protectedPaths);
        if (drifted.length > 0) {
          const ended = {
            ...attempt,
            status: "ended",
            outcome: "errored",
            errorKind: "verification_failed",
            errorMessage: `\u68C0\u6D4B\u5230\u53D7\u4FDD\u62A4\u8DEF\u5F84\u88AB\u6539\u52A8: ${drifted.join(", ")}`,
            protectedPathDrift: drifted,
            endedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          await orch.appendAndBroadcast(rec, "attempt.ended", { attempt: ended, spendDeltaUsd: totalAttemptCost }, { attemptId });
          const humanNode = transitionNodeStatus(
            {
              ...rec.state.nodes[nodeId],
              activeAttemptId: void 0,
              waitingReason: `\u53D7\u4FDD\u62A4\u8DEF\u5F84\u6539\u52A8\u544A\u8B66: ${drifted.join(", ")}`
            },
            "waiting_human"
          );
          await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: humanNode });
          await orch.appendAndBroadcast(rec, "run.status_changed", { status: "needs_attention" });
          await orch.emitDurableNotice(
            rec,
            `\u6B65\u9AA4\u300C${planNode.title}\u300D\u6539\u52A8\u4E86\u53D7\u4FDD\u62A4\u8DEF\u5F84\uFF08${drifted.join(", ")}\uFF09\uFF0C\u5DF2\u6682\u505C\u7B49\u5F85\u7528\u6237\u786E\u8BA4\u3002`
          );
          return;
        }
      }
      const cmdAcceptances = planNode.acceptance.filter((a) => a.kind === "command");
      const verifyResults = [];
      let cmdFailedMsg = "";
      for (const acc of cmdAcceptances) {
        const res = await runVerificationCommand(workerCwd, acc);
        verifyResults.push({
          kind: "command",
          passed: res.passed,
          exitCode: res.exitCode,
          summary: `${res.cmd} ${res.args.join(" ")} -> exit ${res.exitCode}`
        });
        if (!res.passed) {
          cmdFailedMsg = `\u6821\u9A8C\u547D\u4EE4\u5931\u8D25 (${res.cmd} exit=${res.exitCode}): ${(res.stderr || res.stdout).slice(0, 300)}`;
          break;
        }
      }
      if (cmdFailedMsg) {
        await handleAttemptFailure(
          orch,
          rec,
          planNode,
          { ...attempt, verificationResults: verifyResults },
          {
            errorKind: "verification_failed",
            errorMessage: cmdFailedMsg,
            spendUsd: totalAttemptCost,
            wt,
            durationMs: Date.now() - startedMs
          },
          kickDriveRun
        );
        return;
      }
      const reviewAcc = planNode.acceptance.find((a) => a.kind === "review");
      if (reviewAcc && reviewAcc.kind === "review") {
        const reviewerRoute = pickCrossFamilyReviewer(
          locked.assignment,
          catalog,
          reviewAcc.reviewer.preferredRoute,
          reviewAcc.reviewer.differentFamily ?? true
        );
        const reviewRes = await defaultCrossFamilyReview(orch, {
          runId: rec.state.runId,
          node: planNode,
          attempt,
          cwd: workerCwd,
          reviewerRoute,
          changesSummary
        });
        verifyResults.push({
          kind: "review",
          passed: reviewRes.approved,
          summary: reviewRes.summary
        });
        if (!reviewRes.approved) {
          reviewRound += 1;
          const maxRounds = reviewAcc.maxRounds ?? 2;
          if (reviewRound <= maxRounds) {
            const backToActive = transitionNodeStatus(
              { ...rec.state.nodes[nodeId], reviewRoundsUsed: reviewRound },
              "active"
            );
            await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: backToActive });
            const handoff = assembleHandoffBundle({
              node: planNode,
              previousAttempt: { ...attempt, errorKind: "verification_failed", errorMessage: reviewRes.summary },
              progressNotes: await readFile4(join8(workerCwd, ".collab-node", "progress.md"), "utf8").catch(() => ""),
              gitStatusSummary: changesSummary,
              diffStatSummary: "",
              recentTurnsSummary: summary,
              failureDetail: `\u72EC\u7ACB\u5BA1\u67E5\u672A\u901A\u8FC7\uFF08\u7B2C ${reviewRound} \u8F6E\uFF09\uFF1A${reviewRes.summary}`
            });
            currentPrompt = handoff;
            continue;
          }
          const ended = {
            ...attempt,
            status: "ended",
            outcome: "errored",
            errorKind: "verification_failed",
            errorMessage: `\u8FDE\u7EED ${maxRounds} \u8F6E\u4EA4\u53C9\u5BA1\u67E5\u672A\u901A\u8FC7: ${reviewRes.summary}`,
            verificationResults: verifyResults,
            endedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          await orch.appendAndBroadcast(rec, "attempt.ended", { attempt: ended, spendDeltaUsd: totalAttemptCost }, { attemptId });
          const humanNode = transitionNodeStatus(
            {
              ...rec.state.nodes[nodeId],
              activeAttemptId: void 0,
              reviewRoundsUsed: reviewRound,
              waitingReason: ended.errorMessage
            },
            "waiting_human"
          );
          await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: humanNode });
          await orch.appendAndBroadcast(rec, "run.status_changed", { status: "needs_attention" });
          await orch.emitDurableNotice(
            rec,
            `\u6B65\u9AA4\u300C${planNode.title}\u300D\u8FDE\u7EED ${maxRounds} \u8F6E\u72EC\u7ACB\u5BA1\u67E5\u672A\u901A\u8FC7\uFF0C\u8BF7\u67E5\u770B\u5BA1\u67E5\u53CD\u9988\u5E76\u51B3\u7B56\u3002`
          );
          return;
        }
      }
      const mergingNode = transitionNodeStatus(
        { ...rec.state.nodes[nodeId], activeAttemptId: void 0, candidateCommitOid: candidateOid || void 0 },
        "merging"
      );
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: mergingNode });
      if (wt && candidateOid && rec.state.integrationTipOid) {
        await orch.appendAndBroadcast(
          rec,
          "git.intent_publish",
          { nodeId, candidateOid, expectedOldOid: rec.state.integrationTipOid },
          { attemptId, operationId: `pub-${attemptId}` }
        );
        const pub = await mergeVerifyAndPublishCAS({
          repoPath: rec.state.workspacePath,
          runId: rec.state.runId,
          integrationBranch: rec.state.integrationBranch,
          candidateOid,
          expectedOldOid: rec.state.integrationTipOid,
          worktreesRoot: orch.worktreesRoot,
          verifyMergedTree: async (detachedPath) => {
            for (const acc of cmdAcceptances) {
              const r = await runVerificationCommand(detachedPath, acc);
              if (!r.passed) return { passed: false, summary: `${r.cmd} exit=${r.exitCode}` };
            }
            return { passed: true, summary: "\u96C6\u6210\u6811\u6821\u9A8C\u901A\u8FC7" };
          }
        });
        await orch.appendAndBroadcast(
          rec,
          "git.published",
          { nodeId, candidateOid: pub.publishedOid, attemptId },
          { attemptId }
        );
      }
      const endedOk = {
        ...attempt,
        status: "ended",
        outcome: "delivered",
        verificationResults: verifyResults,
        headline: summary || void 0,
        endedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await orch.appendAndBroadcast(rec, "attempt.ended", { attempt: endedOk, spendDeltaUsd: totalAttemptCost }, { attemptId });
      const succeeded = transitionNodeStatus(
        {
          ...rec.state.nodes[nodeId],
          activeAttemptId: void 0,
          reviewRoundsUsed: reviewRound,
          pendingHandoffNotes: void 0
        },
        "succeeded"
      );
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: succeeded });
      await orch.onAttemptCompleted?.({
        route: locked.assignment,
        taskType: planNode.taskType,
        succeeded: true,
        retries: Math.max(0, locked.attemptsUsed - 1),
        durationMs: Date.now() - startedMs
      });
      return;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await handleAttemptFailure(
      orch,
      rec,
      planNode,
      attempt,
      {
        errorKind: classifyError(msg),
        errorMessage: msg,
        spendUsd: totalAttemptCost,
        wt,
        durationMs: Date.now() - startedMs
      },
      kickDriveRun
    );
  } finally {
    if (wt) {
      await removeStepWorktree(rec.state.workspacePath, wt).catch(() => {
      });
    }
  }
}
async function handleAttemptFailure(orch, rec, planNode, attempt, info, kickDriveRun) {
  const nodeId = planNode.id;
  const catalog = orch.getCatalog();
  const groupId = resolveQuotaGroup(attempt.route, catalog);
  const nowMs = orch.now?.() ?? Date.now();
  if (info.errorKind === "quota_exhausted" || info.errorKind === "auth_expired" || info.errorKind === "insufficient_credit") {
    const prev = rec.state.breakers?.[groupId] ?? createInitialBreaker(groupId);
    const opened = openBreaker(prev, info.errorKind, nowMs);
    await orch.appendAndBroadcast(rec, "breaker.updated", { groupId, breaker: opened });
  }
  const endedAttempt = {
    ...attempt,
    status: "ended",
    outcome: "errored",
    errorKind: info.errorKind,
    errorMessage: info.errorMessage,
    endedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await orch.appendAndBroadcast(
    rec,
    "attempt.ended",
    { attempt: endedAttempt, spendDeltaUsd: info.spendUsd ?? 0 },
    { attemptId: attempt.id }
  );
  const nodeRt = rec.state.nodes[nodeId];
  const sameRetries = nodeRt.sameErrorRetries?.[info.errorKind] ?? 0;
  const nextSameRetries = { ...nodeRt.sameErrorRetries ?? {}, [info.errorKind]: sameRetries + 1 };
  const decision = decideErrorResponse({
    errorKind: info.errorKind,
    currentRoute: attempt.route,
    fallbacks: nodeRt.fallbacks,
    catalog,
    breakers: rec.state.breakers ?? {},
    quotaPolicy: planNode.quotaPolicyOverride ?? rec.state.plan.quotaPolicy,
    budget: rec.state.plan.budget,
    currentSpendUsd: rec.state.totalEstimatedSpendUsd,
    sameErrorRetries: sameRetries,
    nowMs
  });
  if (decision.action === "wait_quota" && decision.waitUntilMs) {
    const waitMs = Math.max(20, decision.waitUntilMs - nowMs);
    const waitingNode = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: void 0,
        // Quota waiting does not burn attempt budget
        attemptsUsed: Math.max(0, nodeRt.attemptsUsed - 1),
        quotaWaitUntil: new Date(decision.waitUntilMs).toISOString(),
        quotaWaitSource: "estimated",
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries
      },
      "waiting_quota"
    );
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: waitingNode });
    const scaledDelay = Math.max(15, Math.round(waitMs * (orch.quotaWaitScale ?? 1)));
    orch.scheduleWakeup(rec.state.runId, scaledDelay, async () => {
      const latest = rec.state.nodes[nodeId];
      if (!latest || latest.status !== "waiting_quota") return;
      const resumed = transitionNodeStatus({ ...latest, quotaWaitUntil: void 0, waitingReason: void 0 }, "ready");
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: resumed });
      await kickDriveRun();
    });
    return;
  }
  if (decision.action === "switch_fallback" && decision.selectedRoute) {
    const handoffNote = assembleHandoffBundle({
      node: planNode,
      previousAttempt: endedAttempt,
      progressNotes: info.wt ? await readFile4(join8(info.wt.realWorktreePath, ".collab-node", "progress.md"), "utf8").catch(() => "") : "",
      gitStatusSummary: "",
      diffStatSummary: "",
      recentTurnsSummary: attempt.headline ?? "",
      failureDetail: decision.reason
    });
    const nextNode = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: void 0,
        assignment: {
          ...decision.selectedRoute,
          pinnedByUser: nodeRt.assignment.pinnedByUser,
          rationale: decision.reason
        },
        swappedFromInitial: true,
        swapReason: decision.reason,
        pendingHandoffNotes: [handoffNote],
        sameErrorRetries: nextSameRetries
      },
      "ready"
    );
    await orch.appendAndBroadcast(rec, "node.assignment_swapped", { nodeId, nodeState: nextNode });
    return;
  }
  if ((decision.action === "retry_same" || decision.action === "retry_new_session_handoff") && nodeRt.attemptsUsed < rec.state.plan.budget.maxAttemptsPerNode) {
    const nextAssignment = decision.stripEffort ? { ...nodeRt.assignment, effort: null } : nodeRt.assignment;
    const notes = decision.action === "retry_new_session_handoff" ? [
      assembleHandoffBundle({
        node: planNode,
        previousAttempt: endedAttempt,
        progressNotes: "",
        gitStatusSummary: "",
        diffStatSummary: "",
        recentTurnsSummary: "",
        failureDetail: decision.reason
      })
    ] : nodeRt.pendingHandoffNotes;
    const readyAgain = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: void 0,
        assignment: nextAssignment,
        pendingHandoffNotes: notes,
        sameErrorRetries: nextSameRetries
      },
      "ready"
    );
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: readyAgain });
    return;
  }
  if (decision.action === "escalate_host" && nodeRt.hostFeedbackRetriesUsed < 2 && nodeRt.attemptsUsed < rec.state.plan.budget.maxAttemptsPerNode) {
    const humanWait = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: void 0,
        hostFeedbackRetriesUsed: nodeRt.hostFeedbackRetriesUsed + 1,
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries
      },
      "waiting_human"
    );
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: humanWait });
    await orch.appendAndBroadcast(rec, "run.status_changed", { status: "needs_attention" });
    await orch.emitDurableNotice(
      rec,
      `\u6B65\u9AA4\u300C${planNode.title}\u300D\u9047\u5230\u95EE\u9898\uFF08${info.errorKind}: ${info.errorMessage}\uFF09\uFF0C\u8BF7\u4F1A\u8BCA\u540E\u51B3\u5B9A\u7EE7\u7EED\u3001\u8C03\u6574\u65B9\u6848\u6216\u8F6C\u4EBA\u5DE5\u5904\u7406\u3002`
    );
    return;
  }
  if (decision.action === "waiting_human") {
    const waitingHuman = transitionNodeStatus(
      {
        ...nodeRt,
        activeAttemptId: void 0,
        waitingReason: decision.reason,
        sameErrorRetries: nextSameRetries
      },
      "waiting_human"
    );
    await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: waitingHuman });
    await orch.appendAndBroadcast(rec, "run.status_changed", { status: "needs_attention" });
    await orch.emitDurableNotice(rec, `\u6B65\u9AA4\u300C${planNode.title}\u300D\u5DF2\u6682\u505C\uFF1A${decision.reason}`);
    return;
  }
  const failedState = transitionNodeStatus(
    { ...nodeRt, activeAttemptId: void 0, waitingReason: info.errorMessage, sameErrorRetries: nextSameRetries },
    "failed"
  );
  await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: failedState });
  await markDownstreamBlocked(orch, rec, nodeId);
  await orch.onAttemptCompleted?.({
    route: attempt.route,
    taskType: planNode.taskType,
    succeeded: false,
    retries: Math.max(0, nodeRt.attemptsUsed - 1),
    durationMs: info.durationMs ?? 0
  });
}
async function isCommitAncestorOfRef(repoPath, commitOid, refName) {
  try {
    await execFileAsync5(
      "git",
      ["--no-optional-locks", "-C", repoPath, "merge-base", "--is-ancestor", commitOid, refName],
      { windowsHide: true }
    );
    return true;
  } catch {
    return false;
  }
}
async function reconcileRunAfterCrash(orch, rec, events) {
  const startedAttemptIds = new Set(Object.keys(rec.state.attempts));
  for (const ev of events) {
    if (ev.type === "attempt.intent_spawn" && ev.attemptId && !startedAttemptIds.has(ev.attemptId)) {
      const nodeId = String(ev.payload.nodeId ?? "");
      const node = rec.state.nodes[nodeId];
      const orphanAttempt = {
        id: ev.attemptId,
        nodeId,
        attemptNumber: node?.attemptsUsed ?? 1,
        route: ev.payload.route ?? node.assignment,
        status: "ended",
        outcome: "interrupted",
        errorKind: "crash",
        errorMessage: "\u542F\u52A8\u8FDB\u7A0B\u524D\u5BBF\u4E3B\u4E2D\u65AD\uFF0C\u5DF2\u5B89\u5168\u6536\u56DE\u4E14\u672A\u6D88\u8017\u91CD\u8BD5\u9884\u7B97",
        isFallback: false,
        needsReconciliation: true,
        startedAt: ev.timestamp,
        endedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await orch.appendAndBroadcast(rec, "attempt.ended", { attempt: orphanAttempt }, { attemptId: ev.attemptId });
      if (node && node.status === "active") {
        const ready = transitionNodeStatus(
          {
            ...node,
            activeAttemptId: void 0,
            attemptsUsed: Math.max(0, node.attemptsUsed - 1)
          },
          "ready"
        );
        await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: ready });
      }
    }
  }
  for (const [nodeId, node] of Object.entries(rec.state.nodes)) {
    if (node.status === "active" && node.activeAttemptId) {
      const att = rec.state.attempts[node.activeAttemptId];
      if (att && att.status !== "ended") {
        const ended = {
          ...att,
          status: "ended",
          outcome: "interrupted",
          errorKind: "crash",
          errorMessage: "\u8FDB\u7A0B\u56E0\u91CD\u542F\u6216\u4E2D\u65AD\u5931\u8054\uFF0C\u51C6\u5907\u643A\u5E26\u4EA4\u63A5\u4E0A\u4E0B\u6587\u91CD\u65B0\u6267\u884C",
          needsReconciliation: true,
          endedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        await orch.appendAndBroadcast(rec, "attempt.ended", { attempt: ended }, { attemptId: att.id });
      }
      const recovered = transitionNodeStatus(
        {
          ...rec.state.nodes[nodeId],
          activeAttemptId: void 0,
          pendingHandoffNotes: [
            ...rec.state.nodes[nodeId].pendingHandoffNotes ?? [],
            "\u4E0A\u4E00\u5C1D\u8BD5\u56E0\u5BBF\u4E3B\u91CD\u8F7D\u4E2D\u65AD\uFF0C\u8BF7\u68C0\u67E5\u5DE5\u4F5C\u533A\u73B0\u72B6\u5E76\u7EE7\u7EED\u5B8C\u6210\u672C\u6B65\u9AA4\u3002"
          ]
        },
        "ready"
      );
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: recovered });
    }
  }
  const publishedAttempts = new Set(
    events.filter((e) => e.type === "git.published").map((e) => e.attemptId).filter(Boolean)
  );
  for (const ev of events) {
    if (ev.type === "git.intent_publish" && ev.attemptId && !publishedAttempts.has(ev.attemptId)) {
      const nodeId = String(ev.payload.nodeId ?? "");
      const candidateOid = String(ev.payload.candidateOid ?? "");
      const node = rec.state.nodes[nodeId];
      if (!node || node.status === "succeeded") continue;
      const refName = `refs/heads/${rec.state.integrationBranch}`;
      const alreadyMerged = candidateOid ? await isCommitAncestorOfRef(rec.state.workspacePath, candidateOid, refName) : false;
      if (alreadyMerged && (node.status === "merging" || node.status === "verifying")) {
        await orch.appendAndBroadcast(
          rec,
          "git.published",
          { nodeId, candidateOid, attemptId: ev.attemptId },
          { attemptId: ev.attemptId }
        );
        if (node.status === "verifying") {
          const m = transitionNodeStatus(node, "merging");
          await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: m });
        }
        const s = transitionNodeStatus(rec.state.nodes[nodeId], "succeeded");
        await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: s });
      } else if (node.status === "verifying" || node.status === "merging") {
        const ready = transitionNodeStatus({ ...node, activeAttemptId: void 0 }, "ready");
        await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: ready });
      }
    }
  }
  for (const [nodeId, node] of Object.entries(rec.state.nodes)) {
    if (node.status === "verifying" || node.status === "merging") {
      const ready = transitionNodeStatus({ ...node, activeAttemptId: void 0 }, "ready");
      await orch.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState: ready });
    }
  }
  const pending = Object.values(rec.state.pendingNotices ?? {});
  for (const n of pending) {
    await orch.emitDurableNotice(rec, n.text, n.noticeId);
  }
}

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
  activeSessions = /* @__PURE__ */ new Map();
  activeDriveLoops = /* @__PURE__ */ new Map();
  wakeupTimers = /* @__PURE__ */ new Set();
  approvingRuns = /* @__PURE__ */ new Set();
  disposed = false;
  secrets = [];
  reviewRunner;
  quotaWaitScale;
  worktreesRoot;
  nowFn;
  onAttemptCompleted;
  constructor(opts = {}) {
    this.stateDirName = opts.stateDirName ?? ".collab";
    this.lockManager = new PhysicalRepoLockManager(opts.locksRoot);
    this.worktreesRoot = opts.worktreesRoot;
    this.nowFn = opts.now;
    this.reviewRunner = opts.reviewRunner;
    this.quotaWaitScale = opts.quotaWaitScale;
    this.onAttemptCompleted = opts.onAttemptCompleted;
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
    this.emitStream({
      channel: "run",
      runId: "__catalog__",
      data: { type: "catalog.updated", catalog }
    });
  }
  setSecrets(secrets) {
    this.secrets = secrets;
    for (const rec of this.runs.values()) rec.store.setSecrets(secrets);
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
  async appendAndBroadcast(rec, type, payload, opts) {
    const ev = await rec.store.append(type, payload, {
      epoch: rec.lockEpoch,
      runId: rec.state.runId,
      attemptId: opts?.attemptId,
      operationId: opts?.operationId
    });
    rec.state = rec.store.getState();
    this.emitStream({
      channel: "run",
      runId: rec.state.runId,
      seq: ev.seq,
      data: { type: ev.type, state: rec.state }
    });
    return ev;
  }
  async emitDurableNotice(rec, text, existingNoticeId) {
    const noticeId = existingNoticeId ?? `${rec.state.runId}:${rec.state.lastSeq + 1}`;
    if (!existingNoticeId) {
      await this.appendAndBroadcast(rec, "notice.queued", { noticeId, text });
    }
    if (this.noticeCallback) {
      await this.noticeCallback({
        noticeId,
        runId: rec.state.runId,
        captainSessionId: rec.state.captainSessionId,
        text
      });
      await this.appendAndBroadcast(rec, "notice.delivered", { noticeId });
    }
  }
  createOrchestratorContext() {
    return {
      stateDirName: this.stateDirName,
      worktreesRoot: this.worktreesRoot,
      now: this.nowFn,
      getDriver: (id) => this.getDriver(id),
      getCatalog: () => this.catalog,
      emitStream: (ev) => this.emitStream(ev),
      appendAndBroadcast: (rec, type, payload, opts) => this.appendAndBroadcast(rec, type, payload, opts),
      emitDurableNotice: (rec, text, noticeId) => this.emitDurableNotice(rec, text, noticeId),
      scheduleWakeup: (_runId, delayMs, cb) => {
        const timer = setTimeout(() => {
          this.wakeupTimers.delete(timer);
          if (!this.disposed) void cb();
        }, delayMs);
        timer.unref?.();
        this.wakeupTimers.add(timer);
      },
      registerSession: (attemptId, session, abort) => {
        this.activeSessions.set(attemptId, { session, abort });
      },
      unregisterSession: (attemptId) => {
        this.activeSessions.delete(attemptId);
      },
      isDisposed: () => this.disposed,
      reviewRunner: this.reviewRunner,
      quotaWaitScale: this.quotaWaitScale,
      onAttemptCompleted: this.onAttemptCompleted
    };
  }
  async proposePlan(input) {
    const validation = validatePlanSpec(input.plan, this.catalog);
    if (!validation.valid) {
      throw new Error(
        `PLAN_VALIDATION_FAILED: ${validation.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`
      );
    }
    const repo = await resolvePhysicalRepoIdentity(input.workspacePath);
    const runId = input.runId ?? `run-${randomUUID2().slice(0, 8)}`;
    const runDir = join9(input.workspacePath, this.stateDirName, "runs", runId);
    const store = new RunEventStore(runDir);
    store.setSecrets(this.secrets);
    const ownerId = `collab-${process.pid}-${randomUUID2().slice(0, 6)}`;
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
      breakers: {},
      pendingSteers: {},
      pendingNotices: {},
      lastSeq: 0,
      epoch: lock.epoch,
      createdAt: now,
      updatedAt: now,
      totalEstimatedSpendUsd: 0,
      softConstraintWarnings: validation.softWarnings
    };
    const ev = await store.append("run.created", { initialState }, { epoch: lock.epoch, runId });
    const state = store.getState();
    const isGitRepo = await isGitRepository(input.workspacePath);
    this.runs.set(runId, { state, store, repoKeyHash: repo.repoKeyHash, ownerId, lockEpoch: lock.epoch, isGitRepo });
    this.emitStream({ channel: "run", runId, seq: ev.seq, data: { type: ev.type, state } });
    return { run: state, softWarnings: validation.softWarnings };
  }
  /** Recovers a persisted run after host restart / HMR and reconciles all 4 crash windows. */
  async recoverRun(input) {
    const repo = await resolvePhysicalRepoIdentity(input.workspacePath);
    const runDir = join9(input.workspacePath, this.stateDirName, "runs", input.runId);
    const store = new RunEventStore(runDir);
    const { state, events } = await store.loadOrReplay();
    if (!state) throw new Error(`RUN_NOT_FOUND_ON_DISK: ${input.runId}`);
    const ownerId = `collab-${process.pid}-${randomUUID2().slice(0, 6)}`;
    const lock = await this.lockManager.acquire({
      repoKeyHash: repo.repoKeyHash,
      repoCommonDir: repo.repoCommonDir,
      ownerId,
      runId: input.runId
    });
    const isGitRepo = await isGitRepository(input.workspacePath);
    const rec = {
      state,
      store,
      repoKeyHash: repo.repoKeyHash,
      ownerId,
      lockEpoch: lock.epoch,
      isGitRepo
    };
    this.runs.set(input.runId, rec);
    const orch = this.createOrchestratorContext();
    await reconcileRunAfterCrash(orch, rec, events);
    if ((input.autoResume ?? true) && rec.state.approvedByUser && !rec.state.paused && rec.state.status === "running") {
      void this.kickDriveRun(input.runId);
    }
    return rec.state;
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
    await this.appendAndBroadcast(rec, "run.plan_revised", { plan: input.plan });
    return { run: rec.state, softWarnings: validation.softWarnings };
  }
  async swapNodeAssignment(input) {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    const current = rec.state.nodes[input.nodeId];
    if (!current) throw new Error(`NODE_NOT_FOUND: ${input.nodeId}`);
    const nextNode = swapUnstartedAssignment(current, input.expectedVersion, input.nextRoute, input.reason);
    await this.appendAndBroadcast(rec, "node.assignment_swapped", { nodeId: input.nodeId, nodeState: nextNode });
    return rec.state;
  }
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
      throw new Error("PLAN_HASH_MISMATCH: \u65B9\u6848\u5185\u5BB9\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u6279\u51C6");
    }
    this.approvingRuns.add(input.runId);
    try {
      await this.appendAndBroadcast(rec, "run.approved", { planHash: computedHash });
      void this.kickDriveRun(input.runId);
      return rec.state;
    } finally {
      this.approvingRuns.delete(input.runId);
    }
  }
  async steerNode(runId, nodeId, text) {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    const node = rec.state.nodes[nodeId];
    if (!node) throw new Error(`NODE_NOT_FOUND: ${nodeId}`);
    await this.appendAndBroadcast(rec, "node.steer_queued", { nodeId, text });
    const active = node.activeAttemptId ? this.activeSessions.get(node.activeAttemptId) : void 0;
    if (active?.session.steer) {
      await active.session.steer(text);
      return { liveDelivered: true };
    }
    return { liveDelivered: false };
  }
  async pauseRun(runId) {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    if (!rec.state.paused) {
      await this.appendAndBroadcast(rec, "run.paused", {});
    }
    return rec.state;
  }
  async resumeRun(runId) {
    const rec = this.runs.get(runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${runId}`);
    if (rec.state.paused || rec.state.status === "needs_attention") {
      await this.appendAndBroadcast(rec, "run.resumed", {});
      void this.kickDriveRun(runId);
    }
    return rec.state;
  }
  async resolveHumanIntervention(input) {
    const rec = this.runs.get(input.runId);
    if (!rec) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    const node = rec.state.nodes[input.nodeId];
    if (!node) throw new Error(`NODE_NOT_FOUND: ${input.nodeId}`);
    if (node.status !== "waiting_human") {
      throw new Error(`INVALID_STATE: \u8282\u70B9 ${input.nodeId} \u5F53\u524D\u4E3A ${node.status}\uFF0C\u4E0D\u5728\u7B49\u5F85\u4EBA\u5DE5\u5904\u7406\u72B6\u6001`);
    }
    if (input.action === "skip") {
      const skipped = transitionNodeStatus({ ...node, waitingReason: void 0 }, "skipped");
      await this.appendAndBroadcast(rec, "node.status_changed", { nodeId: input.nodeId, nodeState: skipped });
    } else if (input.action === "cancel") {
      const cancelled = transitionNodeStatus({ ...node, waitingReason: void 0 }, "cancelled");
      await this.appendAndBroadcast(rec, "node.status_changed", { nodeId: input.nodeId, nodeState: cancelled });
    } else {
      const notes = [...node.pendingHandoffNotes ?? [], ...input.guidance ? [`\u4EBA\u5DE5\u6279\u793A\uFF1A${input.guidance}`] : []];
      const nextAssignment = input.nextRoute ? { ...input.nextRoute, pinnedByUser: true, rationale: input.guidance ?? "\u4EBA\u5DE5\u6307\u5B9A\u91CD\u8DD1" } : node.assignment;
      const ready = transitionNodeStatus(
        {
          ...node,
          assignment: nextAssignment,
          swappedFromInitial: Boolean(input.nextRoute) || node.swappedFromInitial,
          pendingHandoffNotes: notes,
          waitingReason: void 0
        },
        "ready"
      );
      await this.appendAndBroadcast(rec, "node.status_changed", { nodeId: input.nodeId, nodeState: ready });
    }
    if (rec.state.status === "needs_attention") {
      await this.appendAndBroadcast(rec, "run.status_changed", { status: "running" });
    }
    void this.kickDriveRun(input.runId);
    return rec.state;
  }
  async kickDriveRun(runId) {
    if (this.activeDriveLoops.has(runId)) return this.activeDriveLoops.get(runId);
    const loop = this.driveRun(runId).finally(() => {
      if (this.activeDriveLoops.get(runId) === loop) {
        this.activeDriveLoops.delete(runId);
      }
    });
    this.activeDriveLoops.set(runId, loop);
    return loop;
  }
  async driveRun(runId) {
    const rec = this.runs.get(runId);
    if (!rec || this.disposed) return;
    const orch = this.createOrchestratorContext();
    while (!this.disposed) {
      const state = rec.state;
      if (!state.approvedByUser || state.paused || state.status !== "running") break;
      const readyIds = computeReadyNodeIds(state.plan.nodes, state.nodes);
      for (const nodeId of readyIds) {
        const nodeState = transitionNodeStatus(rec.state.nodes[nodeId], "ready");
        await this.appendAndBroadcast(rec, "node.status_changed", { nodeId, nodeState });
      }
      const toRun = Object.values(rec.state.nodes).filter((n) => n.status === "ready");
      if (toRun.length === 0) {
        const waitingQuotaOrHuman = Object.values(rec.state.nodes).some(
          (n) => n.status === "waiting_quota" || n.status === "waiting_human" || n.status === "active" || n.status === "verifying" || n.status === "merging"
        );
        const allTerminal = Object.values(rec.state.nodes).every((n) => TERMINAL_NODE_STATUSES.has(n.status));
        if (allTerminal && !waitingQuotaOrHuman) {
          const allOk = Object.values(rec.state.nodes).every((n) => n.status === "succeeded" || n.status === "skipped");
          const nextStatus = allOk ? "awaiting_acceptance" : "needs_attention";
          await this.emitDurableNotice(
            rec,
            allOk ? `\u534F\u4F5C\u8FD0\u884C ${runId} \u6240\u6709\u6B65\u9AA4\u5DF2\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u7ED3\u679C\u5E76\u5411\u7528\u6237\u6C47\u62A5\u603B\u9A8C\u6536\u3002` : `\u534F\u4F5C\u8FD0\u884C ${runId} \u90E8\u5206\u6B65\u9AA4\u5931\u8D25\u5E76\u8FDB\u5165\u5F85\u5904\u7406\u72B6\u6001\uFF0C\u8BF7\u67E5\u770B\u5E76\u51B3\u5B9A\u4E0B\u4E00\u6B65\u5904\u7406\u3002`
          );
          await this.appendAndBroadcast(rec, "run.status_changed", { status: nextStatus });
          await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch);
        }
        break;
      }
      const batch = !rec.isGitRepo ? [toRun[0]] : toRun;
      await Promise.all(
        batch.map(
          (n) => executeResilientNode(
            orch,
            rec,
            n.nodeId,
            lockNodeForAttempt,
            () => this.kickDriveRun(runId)
          )
        )
      );
    }
  }
  async dispose() {
    this.disposed = true;
    for (const timer of this.wakeupTimers) {
      clearTimeout(timer);
    }
    this.wakeupTimers.clear();
    for (const { abort } of this.activeSessions.values()) {
      abort.abort();
    }
    this.activeSessions.clear();
    await Promise.allSettled([...this.activeDriveLoops.values()]);
    for (const rec of this.runs.values()) {
      await this.lockManager.release(rec.repoKeyHash, rec.ownerId, rec.lockEpoch).catch(() => {
      });
    }
  }
};

// src/runtime/leaderboard.ts
import { request as httpsRequest } from "node:https";
import { readFile as readFile5 } from "node:fs/promises";
import { join as join10 } from "node:path";
var CURATED_BASELINE_LEADERBOARD = [
  { canonicalName: "gpt-6.2-astra", family: "openai", intelligenceIndex: 91, codingIndex: 93, agenticIndex: 92, lcrIndex: 88, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "claude-sonnet-4-5", family: "anthropic", intelligenceIndex: 89, codingIndex: 91, agenticIndex: 90, lcrIndex: 90, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "deepseek-v4.1-flash", family: "deepseek", intelligenceIndex: 84, codingIndex: 86, agenticIndex: 83, lcrIndex: 82, costPerTaskUsd: 0.08, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "gemini-3-pro", family: "google", intelligenceIndex: 88, codingIndex: 87, agenticIndex: 86, lcrIndex: 94, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "glm-5.3", family: "zhipu", intelligenceIndex: 82, codingIndex: 84, agenticIndex: 80, lcrIndex: 81, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "grok-4", family: "xai", intelligenceIndex: 86, codingIndex: 85, agenticIndex: 84, lcrIndex: 83, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" },
  { canonicalName: "qwen3-coder", family: "alibaba", intelligenceIndex: 81, codingIndex: 87, agenticIndex: 82, lcrIndex: 80, source: "curated-baseline", fetchedAt: "2026-11-01T00:00:00Z" }
];
var DEFAULT_ALIASES = {
  "cn:deepseek-v4.1-flash": "deepseek-v4.1-flash",
  "cn:glm-5.3": "glm-5.3",
  "global:gpt-6-luna": "gpt-6.2-astra"
};
function importLeaderboardSnapshot(rawJson) {
  const parsed = JSON.parse(rawJson);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (Array.isArray(parsed)) {
    const entries2 = parsed.map((item) => normalizeAaRecord(item, now));
    return { schemaVersion: 1, updatedAt: now, source: "imported-array", entries: entries2, aliases: { ...DEFAULT_ALIASES } };
  }
  const obj = parsed;
  const dataArray = Array.isArray(obj.data) ? obj.data : Array.isArray(obj.entries) ? obj.entries : [];
  const entries = dataArray.map((item) => normalizeAaRecord(item, now));
  const aliases = typeof obj.aliases === "object" && obj.aliases !== null ? { ...DEFAULT_ALIASES, ...obj.aliases } : { ...DEFAULT_ALIASES };
  return {
    schemaVersion: 1,
    updatedAt: now,
    source: typeof obj.source === "string" ? obj.source : "imported",
    entries,
    aliases
  };
}
function normalizeAaRecord(item, now) {
  const evals = item.evaluations ?? item;
  const canonicalName = String(item.canonicalName ?? item.slug ?? item.name ?? "unknown");
  const creator = String(item.model_creator?.name ?? item.family ?? "").toLowerCase();
  let family = "unknown";
  if (creator.includes("openai")) family = "openai";
  else if (creator.includes("anthropic")) family = "anthropic";
  else if (creator.includes("google")) family = "google";
  else if (creator.includes("deepseek")) family = "deepseek";
  else if (creator.includes("xai")) family = "xai";
  else if (creator.includes("alibaba") || creator.includes("qwen")) family = "alibaba";
  else if (creator.includes("zhipu") || creator.includes("glm")) family = "zhipu";
  else if (creator.includes("moonshot") || creator.includes("kimi")) family = "moonshot";
  return {
    canonicalName,
    family,
    intelligenceIndex: numOrUndef(evals.artificial_analysis_intelligence_index ?? evals.intelligenceIndex),
    codingIndex: numOrUndef(evals.artificial_analysis_coding_index ?? evals.codingIndex),
    agenticIndex: numOrUndef(evals.agenticIndex),
    lcrIndex: numOrUndef(evals.lcrIndex),
    hallucinationIndex: numOrUndef(evals.hallucinationIndex),
    costPerTaskUsd: numOrUndef(evals.costPerTaskUsd),
    source: String(item.source ?? "artificial-analysis"),
    fetchedAt: now
  };
}
function numOrUndef(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : void 0;
}
var LeaderboardManager = class {
  leaderboardPath;
  recordsPath;
  constructor(dataDir) {
    this.leaderboardPath = join10(dataDir, "leaderboard.json");
    this.recordsPath = join10(dataDir, "records.json");
  }
  async loadLeaderboard() {
    const raw = await readFile5(this.leaderboardPath, "utf8").catch(() => "");
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
      }
    }
    return {
      schemaVersion: 1,
      updatedAt: "2026-11-01T00:00:00Z",
      source: "curated-baseline",
      entries: [...CURATED_BASELINE_LEADERBOARD],
      aliases: { ...DEFAULT_ALIASES }
    };
  }
  async saveLeaderboard(data) {
    await atomicWriteFile(this.leaderboardPath, JSON.stringify(data, null, 2));
  }
  async loadBattleRecords() {
    const raw = await readFile5(this.recordsPath, "utf8").catch(() => "");
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed.records) ? parsed.records : [];
    } catch {
      return [];
    }
  }
  async recordOutcome(outcome) {
    const records = await this.loadBattleRecords();
    const existing = records.find(
      (r) => r.agent === outcome.agent && r.provider === outcome.provider && r.model === outcome.model && r.taskType === outcome.taskType
    );
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (existing) {
      const nextRuns = existing.runs + 1;
      existing.avgDurationMs = Math.round((existing.avgDurationMs * existing.runs + outcome.durationMs) / nextRuns);
      existing.runs = nextRuns;
      if (outcome.succeeded) existing.successes += 1;
      existing.totalRetries += outcome.retries;
      existing.lastUpdatedAt = now;
    } else {
      records.push({
        agent: outcome.agent,
        provider: outcome.provider,
        model: outcome.model,
        taskType: outcome.taskType,
        runs: 1,
        successes: outcome.succeeded ? 1 : 0,
        totalRetries: outcome.retries,
        avgDurationMs: Math.round(outcome.durationMs),
        lastUpdatedAt: now
      });
    }
    const payload = { schemaVersion: 1, updatedAt: now, records };
    await atomicWriteFile(this.recordsPath, JSON.stringify(payload, null, 2));
    return records;
  }
};

// src/runtime/scanner.ts
import { execFile as execFile6 } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { delimiter, join as join11 } from "node:path";
import { promisify as promisify6 } from "node:util";
var execFileAsync6 = promisify6(execFile6);
var CLI_KNOWN_SUBDIRS = [
  join11(".qwen", "bin"),
  join11(".grok", "bin"),
  join11(".local", "bin"),
  join11(".cargo", "bin")
];
var CLI_CANDIDATES = [
  { agent: "codex", names: ["codex"] },
  { agent: "claude", names: ["claude"] },
  { agent: "grok", names: ["grok"] },
  { agent: "agy", names: ["agy", "antigravity"] },
  { agent: "qwen", names: ["qwen"] },
  { agent: "opencode", names: ["opencode"], supportsAcp: true },
  { agent: "gemini", names: ["gemini"] },
  { agent: "pi", names: ["pi"], supportsAcp: true },
  { agent: "dsh", names: ["dsh"], supportsAcp: true }
];
var DEFAULT_EFFORTS_BY_FAMILY = {
  openai: { available: ["low", "medium", "high", "xhigh"], suggested: ["medium", "high", "xhigh"], defaultEffort: "high" },
  anthropic: { available: ["low", "medium", "high", "max"], suggested: ["medium", "high"], defaultEffort: "high" },
  google: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "high" },
  deepseek: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "high" },
  zhipu: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "medium" },
  xai: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "medium" },
  alibaba: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "medium" },
  moonshot: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: "medium" },
  unknown: { available: ["low", "medium", "high"], suggested: ["medium", "high"], defaultEffort: null }
};
function canExecute(filePath) {
  try {
    accessSync(filePath, process.platform === "win32" ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function resolveLocalBinary(names) {
  const pathParts = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const home = homedir3();
  const extraDirs = [
    ...CLI_KNOWN_SUBDIRS.map((sub) => join11(home, sub)),
    ...process.env.APPDATA ? [join11(process.env.APPDATA, "npm")] : []
  ];
  const dirs = [.../* @__PURE__ */ new Set([...pathParts, ...extraDirs])];
  const exts = process.platform === "win32" ? [".cmd", ".exe", ".bat", ""] : [""];
  for (const dir of dirs) {
    for (const base of names) {
      for (const ext of exts) {
        const candidate = join11(dir, `${base}${ext}`);
        if (canExecute(candidate)) return candidate;
      }
    }
  }
  return void 0;
}
async function probeCliVersion(executable, cwd) {
  const resolved = resolveShimCommand(executable);
  const isRawBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved.cmd);
  const cmd = isRawBatch ? process.env.ComSpec ?? "cmd.exe" : resolved.cmd;
  const args = isRawBatch ? ["/d", "/s", "/c", `"${resolved.cmd}" --version`] : [...resolved.baseArgs, "--version"];
  try {
    const { stdout, stderr } = await execFileAsync6(cmd, args, {
      cwd,
      env: buildMinimalEnv(),
      timeout: 3e3,
      windowsHide: true
    });
    const firstLine = `${stdout ?? ""}
${stderr ?? ""}`.split(/\r?\n/).find((l) => l.trim().length > 0);
    return firstLine?.trim().slice(0, 120);
  } catch {
    return void 0;
  }
}
function defaultModelEntryForCli(agent, cliFound) {
  const map = {
    codex: { model: "gpt-6.2-astra", displayName: "Codex CLI (gpt-6.2-astra)", family: "openai", billing: "subscription" },
    claude: { model: "claude-sonnet-4-5", displayName: "Claude Code CLI", family: "anthropic", billing: "subscription" },
    grok: { model: "grok-4", displayName: "Grok CLI", family: "xai", billing: "subscription" },
    agy: { model: "gemini-3-pro", displayName: "Antigravity CLI", family: "google", billing: "subscription" },
    qwen: { model: "qwen3-coder", displayName: "Qwen CLI", family: "alibaba", billing: "unknown" },
    opencode: { model: "opencode-default", displayName: "OpenCode CLI", family: "unknown", billing: "unknown" },
    gemini: { model: "gemini-3-pro", displayName: "Gemini CLI", family: "google", billing: "subscription" },
    pi: { model: "pi-default", displayName: "Pi Coding CLI", family: "unknown", billing: "unknown" },
    dsh: { model: "dsh-acp", displayName: "DSH ACP Profile", family: "deepseek", billing: "unknown" }
  };
  const meta = map[agent] ?? { model: `${agent}-default`, displayName: agent, family: "unknown", billing: "unknown" };
  const efforts = DEFAULT_EFFORTS_BY_FAMILY[meta.family] ?? DEFAULT_EFFORTS_BY_FAMILY.unknown;
  return {
    agent,
    provider: agent,
    model: meta.model,
    displayName: meta.displayName,
    family: meta.family,
    quotaGroup: `cli:${agent}`,
    billing: meta.billing,
    availableEfforts: efforts.available,
    suggestedEfforts: efforts.suggested,
    defaultEffort: efforts.defaultEffort,
    credentialReady: cliFound,
    verified: false,
    isDshNative: false
  };
}
async function scanEnvironmentCatalog(ctx, opts = {}) {
  const catalog = [];
  const clis = [];
  const cwd = opts.cwd ?? process.cwd();
  const shouldProbe = opts.probeClis ?? true;
  if (ctx?.llm) {
    const providers = ctx.llm.listProviders();
    const configurable = ctx.llm.listConfigurableProviders?.() ?? [];
    const configurableMap = new Map(configurable.map((p) => [p.provider, p]));
    for (const p of providers) {
      let models;
      try {
        models = await ctx.llm.listModels(p.id);
      } catch {
        continue;
      }
      const cfgInfo = configurableMap.get(p.id);
      let providerCredReady = true;
      if (ctx.credentials?.describe && cfgInfo?.settingsNs) {
        try {
          const desc = await ctx.credentials.describe({ kind: "settings", namespace: cfgInfo.settingsNs, path: cfgInfo.settingsPath });
          providerCredReady = Boolean(desc.configured);
        } catch {
          providerCredReady = true;
        }
      }
      for (const m of models) {
        const modelId = m.id;
        let resolvedEfforts;
        let defaultEffort = null;
        let contextWindow;
        if (ctx.llm.resolveModelInfo) {
          try {
            const info = await ctx.llm.resolveModelInfo(p.id, modelId);
            contextWindow = info.context?.contextWindow;
            if (info.reasoning?.efforts?.length) {
              resolvedEfforts = info.reasoning.efforts.map((e) => e.id);
              defaultEffort = info.reasoning.defaultEffort ?? resolvedEfforts[0] ?? null;
            }
          } catch {
          }
        }
        const family = inferModelFamily(modelId, p.id);
        const famEfforts = DEFAULT_EFFORTS_BY_FAMILY[family] ?? DEFAULT_EFFORTS_BY_FAMILY.unknown;
        const availableEfforts = resolvedEfforts ?? famEfforts.available;
        catalog.push({
          agent: "dsh",
          provider: p.id,
          model: modelId,
          displayName: m.name ?? `${p.name || p.id} \xB7 ${modelId}`,
          family,
          quotaGroup: `dsh:${p.id}`,
          billing: "pay-per-use",
          contextWindow,
          availableEfforts,
          suggestedEfforts: resolvedEfforts ? resolvedEfforts : famEfforts.suggested,
          defaultEffort: resolvedEfforts ? defaultEffort : famEfforts.defaultEffort,
          credentialReady: providerCredReady,
          verified: providerCredReady,
          isDshNative: true
        });
      }
    }
  }
  if (shouldProbe) {
    for (const candidate of CLI_CANDIDATES) {
      const executable = resolveLocalBinary(candidate.names);
      if (!executable) {
        clis.push({ agent: candidate.agent, executable: "", found: false, supportsAcp: candidate.supportsAcp });
        continue;
      }
      const version = await probeCliVersion(executable, cwd);
      const found = Boolean(executable);
      clis.push({
        agent: candidate.agent,
        executable,
        found,
        version,
        supportsAcp: candidate.supportsAcp
      });
      if (candidate.agent !== "dsh") {
        catalog.push(defaultModelEntryForCli(candidate.agent, found));
      }
    }
  }
  return {
    catalog,
    clis,
    scannedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function watchCatalogHotReload(ctx, onRefresh, debounceMs = 250) {
  let timer;
  let disposed = false;
  const trigger = () => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) void onRefresh();
    }, debounceMs);
    timer.unref?.();
  };
  const events = [
    "llm/providers-updated",
    "llm/provider-models-updated",
    "credentials/changed",
    "settings/changed",
    "subagent/providers-updated"
  ];
  const unsubs = events.map((ev) => ctx.on(ev, trigger));
  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    for (const off of unsubs) off();
  };
}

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

// src/runtime/providers-skills.ts
import { createHash as createHash2 } from "node:crypto";
import { existsSync as existsSync9 } from "node:fs";
import { cp, lstat as lstat2, mkdir as mkdir4, readdir as readdir2, readFile as readFile6, rename as rename2, rm as rm3, symlink, writeFile as writeFile3 } from "node:fs/promises";
import { homedir as homedir4 } from "node:os";
import { dirname as dirname4, join as join12, resolve as resolve3 } from "node:path";
function normalizeBaseUrlOrigin(baseUrl) {
  const u = new URL(baseUrl);
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error(`INVALID_BASE_URL: \u4EC5\u652F\u6301 http/https \u63A5\u53E3\u5730\u5740 (${u.protocol})`);
  }
  return u.origin.toLowerCase();
}
async function importCcSwitchMetadata(ccSwitchDir = join12(homedir4(), ".cc-switch")) {
  if (!existsSync9(ccSwitchDir)) return [];
  const candidates = (await readdir2(ccSwitchDir)).filter((f) => f.endsWith(".json"));
  const results = [];
  for (const file of candidates) {
    const full = join12(ccSwitchDir, file);
    const raw = await readFile6(full, "utf8").catch(() => "");
    if (!raw) continue;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const collect = (item, idx) => {
      const rawUrl = item.baseUrl ?? item.base_url ?? item.endpoint ?? item.apiBase;
      if (typeof rawUrl !== "string") return;
      let origin;
      try {
        origin = normalizeBaseUrlOrigin(rawUrl);
      } catch {
        return;
      }
      const id = String(item.id ?? `${file}-${idx}`);
      const name2 = String(item.name ?? item.label ?? id);
      const driverRaw = String(item.app ?? item.driver ?? item.type ?? "").toLowerCase();
      const driver = driverRaw.includes("codex") ? "codex" : driverRaw.includes("claude") ? "claude" : "openai-compatible";
      const model = typeof item.model === "string" ? item.model : void 0;
      results.push({ id, name: name2, driver, baseUrl: rawUrl, boundOrigin: origin, defaultModel: model, sourceFile: file });
    };
    if (Array.isArray(parsed)) {
      parsed.forEach((p, idx) => {
        if (p && typeof p === "object") collect(p, idx);
      });
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed;
      if (Array.isArray(obj.providers)) {
        obj.providers.forEach((p, idx) => {
          if (p && typeof p === "object") collect(p, idx);
        });
      } else {
        collect(obj, 0);
      }
    }
  }
  return results;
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
function registerCollabWebRoutes(ctx, service, opts = {}) {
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
  registerAuthed("exact", "/api/dsh-collab/steer", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const out = await service.steerNode(
        String(body.runId ?? ""),
        String(body.nodeId ?? ""),
        String(body.text ?? "")
      );
      sendJson(res, 200, { ok: true, ...out });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/pause", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const run = await service.pauseRun(String(body.runId ?? ""));
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/resume", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const run = await service.resumeRun(String(body.runId ?? ""));
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/resolve-human", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const action = body.action === "skip" || body.action === "cancel" ? body.action : "retry";
      const run = await service.resolveHumanIntervention({
        runId: String(body.runId ?? ""),
        nodeId: String(body.nodeId ?? ""),
        action,
        guidance: typeof body.guidance === "string" ? body.guidance : void 0,
        nextRoute: body.nextRoute
      });
      sendJson(res, 200, { ok: true, run });
    } catch (err) {
      sendJson(res, 409, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/import-leaderboard", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const body = await readJsonBody(req);
      const snapshot = importLeaderboardSnapshot(String(body.rawJson ?? ""));
      if (opts.leaderboardManager) {
        await opts.leaderboardManager.saveLeaderboard(snapshot);
      }
      service.setLeaderboards(snapshot.entries, snapshot.aliases);
      sendJson(res, 200, { ok: true, count: snapshot.entries.length });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
  });
  registerAuthed("exact", "/api/dsh-collab/import-cc-switch", async (req, res) => {
    if (req.method !== "POST") return sendJson(res, 405, { error: "POST required" });
    try {
      const imported = await importCcSwitchMetadata();
      sendJson(res, 200, { ok: true, count: imported.length, items: imported });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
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
data: ${JSON.stringify({ runs, catalog: service.getCatalog() })}

`);
    }
    const unsub = service.subscribeStream((ev) => {
      if (filterRunId && ev.runId !== filterRunId && ev.runId !== "__catalog__") return;
      res.write(`event: ${ev.channel}
data: ${JSON.stringify(ev)}

`);
    });
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(": heartbeat\n\n");
    }, 15e3);
    heartbeat.unref?.();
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
  const dataDir = join13(homedir5(), ".dsh-collab");
  const lbMgr = new LeaderboardManager(dataDir);
  const workerSessions = /* @__PURE__ */ new Set();
  const service = new CollabService({
    stateDirName: stateDir,
    onAttemptCompleted: async (outcome) => {
      const updated = await lbMgr.recordOutcome({
        agent: outcome.route.agent,
        provider: outcome.route.provider,
        model: outcome.route.model,
        taskType: outcome.taskType,
        succeeded: outcome.succeeded,
        retries: outcome.retries,
        durationMs: outcome.durationMs
      });
      service.setBattleRecords(updated);
    }
  });
  const dshDriver = new DshSubagentDriver(() => ctx);
  service.registerDriver(dshDriver);
  service.registerDriver(new CodexDriver());
  service.registerDriver(new ClaudeDriver());
  for (const drv of createGenericCliDrivers()) {
    service.registerDriver(drv);
  }
  service.registerDriver(new AcpDriver());
  const noticeRelay = new DurableNoticeRelay();
  const isWorker = (agent) => {
    if (!agent) return false;
    if (workerSessions.has(agent.id)) return true;
    return false;
  };
  ctx.effect(
    () => dshDriver.installSetupGuard(ctx, [
      "collab_get_roster",
      "collab_get_candidates",
      "collab_propose_plan",
      "collab_revise_plan",
      "collab_status",
      "collab_steer"
    ]),
    "dsh-collab: subagent worker setup guard"
  );
  ctx.effect(() => {
    const refreshCatalog = async () => {
      const scanned = await scanEnvironmentCatalog(ctx, { probeClis: true });
      service.setCatalog(scanned.catalog);
    };
    void (async () => {
      const lb = await lbMgr.loadLeaderboard();
      service.setLeaderboards(lb.entries, lb.aliases);
      service.setBattleRecords(await lbMgr.loadBattleRecords());
      await refreshCatalog();
    })();
    const offWatch = watchCatalogHotReload(ctx, refreshCatalog);
    const offNotice = service.onNotice(async (notice) => {
      noticeRelay.enqueueOrDeliver(ctx, notice);
    });
    return () => {
      offWatch();
      offNotice();
      void service.dispose();
    };
  }, "dsh-collab: service & catalog lifecycle");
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
    disposeWeb = registerCollabWebRoutes(ctx, service, { leaderboardManager: lbMgr });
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
