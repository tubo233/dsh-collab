# Development State

Updated: 2026-11-30 11:12　By: Execution Model
Current Milestone: M3 Complete -> Starting M4　Branch: m3-routing-resilience-ui
Last Green Commit: m3-routing-resilience-ui (`npm run check` 13/13 pass)
Spec Blob Hash: 765a22b27f0447a3af48b95d3f0acaef1a9efba1

## In Progress
- Starting M4 (`m4-drivers-workflows-portable`): Claude/Grok/AGY/Qwen/OpenCode/Gemini/Pi/ACP drivers + `PROJECT.md` / `.acflow.json` SSRF fence / `.acbundle` zip export-import.

## Next
1. Implement `src/drivers/claude.ts`, `src/drivers/cli-generic.ts`, `src/drivers/acp.ts`, and register in `src/server/index.ts`.
2. Implement `src/runtime/portable.ts` (`PROJECT.md`, `.acflow.json`, `.acbundle`).
3. Write & pass `tests/drivers-contract.test.ts` and `tests/security-portable.test.ts`.

## Active ADRs
- None yet.

## Unverified
- Real DSH subagent activation, real Codex/Claude/Grok/AGY CLI headless runs, and DSH Desktop live UI mount (M2–M6).
