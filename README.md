# `@tubo233/dsh-collab`

English | [中文文档](README_ZH.md)

**DSH-native Multi-Agent & Hybrid Model Collaboration Workbench** for **DeepSeek Harness (DSH)**.

Turn the current DSH session into the **Host Coordinator** orchestrating both **DSH-configured LLM models** (`ctx.llm` / `ctx.subagents`) and local **external CLI workers** (`codex`, `claude`, `grok`, `agy`, `qwen`, `opencode`, `gemini`, `pi`, and generic stdio **ACP** agents) with live UI v2 visualization, Git worktree CAS isolation, quota circuit-breakers, and zero runtime dependencies.

## Features

- **Native Host Integration**: `collab_*` tools, `/collab` slash command, byte-locked host system prompt guidance, and `noticeId`-deduplicated captain wakeup.
- **UI v2 Workbench**: Native DSH chat card, header action, and right-sidebar live panel (`Compose`, `Plan Review`, `Live Batch Flow + 400px 4-tab Step Drawer`, `Inbox`, and `Settings`).
- **Strict Approval Gate & Git Worktree CAS**: Zero worker execution prior to user approval; isolated step worktrees, `.collab-node/**` hard exclusion, `protectedPaths` drift detection, detached integration verification, and `git update-ref` CAS publish.
- **Hybrid Model & CLI Routing**: Preserves verbatim colon-containing DSH model IDs (`cn:deepseek-v4.1-flash`, etc.), combines curated + Artificial Analysis benchmarks + local battle records, and handles 9 error classes cleanly without sibling contagion.
- **Portable & Secure**: `.acflow.json` templates (HTTPS + DNS pre-lookup private IP SSRF block + 1MB limit), pure-Node `.acbundle` zip replay with 4-encoding secret redaction, origin-bound worker credentials, read-only `~/.cc-switch` metadata scan, content-addressed skill projection, and multi-channel webhook/chat notifications.
- **Zero Runtime Dependencies**: Prebuilt `lib/index.js` + `lib/client.js`, zero install scripts (`pnpm --ignore-scripts` compatible).

## Installation

Install directly into your DSH Web / Desktop profile:

```bash
dsh plugin --profile web add @tubo233/dsh-collab
```

Or install directly from GitHub:

```bash
dsh plugin --profile web add git+https://github.com/tubo233/dsh-collab.git
```

In DSH Desktop (**Plugins -> Discover -> Manage index sources**), you can also subscribe to this repository's Format-1 market index:

```text
https://raw.githubusercontent.com/tubo233/dsh-collab/main/market-index.json
```

## Development & Verification

```bash
npm run check         # eslint + UI term/color gate + tsc server/client + build + 21+ tests
npm run market:index  # regenerate DSH Format-1 market-index.json
npm run doctor        # inspect Node, Git, DSH, and discovered CLI readiness
```

## Contributing to Community Plugin Markets

1. Publish to GitHub under `https://github.com/tubo233/dsh-collab` and tag the repository with topic **`dsh-plugin`** so community indexers (`dshfind.com` / `dsh-plugin.org`) discover it automatically.
2. Subscribe directly in DSH custom market sources using the Format-1 index:
   `https://raw.githubusercontent.com/tubo233/dsh-collab/main/market-index.json`

## Community Directory Authorization

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

## License

Apache-2.0 — Copyright 2026 wangbo
