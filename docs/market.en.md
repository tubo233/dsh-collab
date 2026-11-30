# DSH Collab — Hybrid Multi-Agent & Model Orchestrator (`@tubo233/dsh-collab`)

Upgrade your current **DeepSeek Harness (DSH)** conversation into a **Host Coordinator** that orchestrates both **DSH-configured native models** and local **external Coding CLIs** (Codex, Claude Code, Grok, Antigravity, Qwen, OpenCode, Gemini, Pi, and stdio ACP agents) inside a native live workflow visualizer.

## Highlights

1. **Plan-as-Contract Host Coordination**
   - Start cleanly via `/collab` or native `collab_*` host tools.
   - **Zero worker launches before explicit user approval**, bound by immutable plan SHA-256 hash and revision.
   - Native chat progress card, header shortcut button, and live SSE right-sidebar workbench (`push` & `fullscreen`).

2. **Hybrid DSH Native Models + External CLIs**
   - Dynamically enumerates `ctx.llm` providers, models (preserving colon-prefixed IDs verbatim), and reasoning efforts alongside local CLI binaries.
   - Hot-reloads catalog updates cleanly across provider, model, credential, settings, and subagent events.

3. **Worktree CAS Isolation & 4-Window Recovery**
   - Write tasks execute in isolated Git worktrees (`collab/<runId>` integration branch), checked against `protectedPaths`, symlink/junction escapes, and verification commands before atomic `git update-ref` CAS publication.
   - Non-Git directories safely fall back to serialized execution.
   - Reconciles all 4 host restart/HMR crash windows automatically and redacts secrets in raw, base64, URL-encoded, and hex forms.

4. **Zero Native Runtime Dependencies**
   - Pure Node.js + ESM + prebuilt `lib/`, zero runtime `dependencies` and zero install lifecycle scripts — ready for `pnpm --ignore-scripts`.
