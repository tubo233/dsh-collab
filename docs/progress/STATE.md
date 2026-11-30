# Development State

Updated: 2026-11-30 11:24　By: Execution Model
Current Milestone: M5 Complete -> Starting M6　Branch: m5-providers-skills-notify
Last Green Commit: m5-providers-skills-notify (`npm run check` 21/21 pass)
Spec Blob Hash: 765a22b27f0447a3af48b95d3f0acaef1a9efba1

## In Progress
- Starting M6 (`m6-market-release`): market docs, Format-1 `market-index.json`, `doctor.mjs`, `npm pack` + DSH `pnpm.cjs --ignore-scripts` + JSDOM SSE mount + real DSH `app.asar` market/detail validator smoke test, merge to `main`, and push as `wangbo`.

## Next
1. Author `docs/market.{zh,en}.md`, `README.md`, `README_ZH.md`, `scripts/generate-market-index.mjs`, and `scripts/doctor.mjs`.
2. Write & pass `tests/package-market-smoke.test.ts` validating `market-index.json`, `locale/*.json`, zero deps, `pnpm.cjs --ignore-scripts` install, and React 18 JSDOM + SSE mount <1s.
3. Run `npm run market:index && npm run doctor && npm run check`, merge to `main` as `wangbo`, verify commit history & `SPEC.md` hash, and push to `origin`.

## Active ADRs
- None yet.

## Unverified
- Real DSH subagent activation, real Codex/Claude/Grok/AGY CLI headless runs, and DSH Desktop live UI mount (M2–M6).
