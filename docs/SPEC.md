# `@tubo233/dsh-collab` Immutable Specification Baseline

- Package: `@tubo233/dsh-collab`
- Repository: `https://github.com/tubo233/dsh-collab.git`
- License: `Apache-2.0`
- Primary Platform: Windows 11 (x64, Node >= 22.19 / 24); macOS/Linux compatible where supported.

## Core Architecture & Differentiation (D1–D7)
1. **D1 (Plan as Contract)**: Current DSH session acts as Host Coordinator (`collab_*` tools + `/collab` slash command + byte-constant `systemPrompt.section`). Supports both automatic task decomposition and manual step-by-step assignment (`pinnedByUser: true`). Approval freezes `planHash`. Unstarted steps may swap workers with confirmation; started steps are locked via CAS.
2. **D2 (Evidence-Based Selection)**: Dynamic discovery of local CLIs (`codex`, `claude`, `grok`, `agy`, `qwen`, `opencode`, `gemini`, `pi`, generic ACP) AND DSH-configured models (`ctx.llm.listProviders()`, `listModels()`, `resolveModelInfo()`). Ranked by task type + Artificial Analysis cache + local battle records (`records.json`) with "Why this worker" score breakdown. Effort defaults to "unset" (`null`) unless explicitly configured.
3. **D3 (Approved Fallback Chains & Workspace Handoff)**: Pre-approved fallback tuples `{ agent, provider, model, effort }`. 9-kind failure classification, per-account-group 3-state circuit breaker (single-flight half-open probe, min 30m backoff doubling to 2h), `wait / fallback / wait-up-to` (6h hard cap), no-contagion rule, reserve-based `maxSpend` guard, and workspace handoff bundles (`handoff-bundle.md`).
4. **D4 (Deterministic Scheduler & Machine Verification)**: Scheduler-owned Git (`worktree` isolation, dirty-workspace 3-way handling, non-Git shared-serial fallback, `.collab-node/**` hard exclusion). Workers never commit. Shell-free `{cmd, args[]}` verification in stripped env, symlink/junction realpath escape checks, `protectedPaths` drift -> `waiting_human`, in-step cross-family `review` gate, and detached integration-tree candidate merge + post-merge verification before `git update-ref` CAS publish to `collab/run-<id>`.
5. **D5 (Windows First-Class + Outbound Notifications)**: `.cmd` shim resolution (`shell: false`), PID + creation-time verified tree cleanup, HMAC-SHA256 generic webhook + WeCom / Feishu / DingTalk / OneBot v11 QQ / ServerChan / PushPlus / Bark / ntfy / Telegram durable outbox.
6. **D6 (Zero-Jargon Live Visualization)**: Chat run card + native DSH right-sidebar tab supporting seamless `push` and `fullscreen` UI v2 (7 OKLCH task-type colors, pulsing only while connected & active, "一眼三问", batch-column SVG DAG + accessible list view, 400px 4-tab drawer, live SSE `(runId+seq, attemptId+offset)` stream, `scripts/check-terms.mjs` enforcing plain human copy).
7. **D7 (Portable Workflows & Bundles)**: `<repo>/.collab/PROJECT.md` mirror, `.acflow.json` parameterized role-slot templates (HTTPS + DNS SSRF private-IP block + 1MB cap + `workspace-write` ceiling + uncollapsed command review), `.acbundle` isolated read-only archive import/export (zero credential/score leakage).

## Packaging & Security Constraints
- Zero runtime npm `dependencies`, zero `prepare`/`postinstall` scripts; pre-built `lib/` committed to Git.
- Never read or persist credential secrets in logs, transcripts, events, or `.acbundle` exports (multi-encoding line-buffer redaction: raw, base64, URL, hex).
- Mandatory DSH subagent `agent/pre-step` `cwd` fallback & sentinel guard.
- Honest `docs/validation.md` distinguishing unit-tested, Windows live-verified, and unverified items.
