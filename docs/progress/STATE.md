# Development State

Updated: 2026-11-30 10:37　By: Execution Model
Current Milestone: M1 Foundation　Branch: m1-foundation
Last Green Commit: (pending M1 check)
Spec Blob Hash: (pending initial commit)

## In Progress
- Setting up M1 package manifest, TypeScript/ESLint/build pipeline, pure domain core, event store, repo lock, server hooks, and minimal UI.

## Next
1. Install devDependencies (`typescript`, `esbuild`, `eslint`, `@typescript-eslint/*`, `fast-check`, `@types/node`, `@types/react`, `react`, `react-dom`) via proxy `127.0.0.1:1080`.
2. Implement `src/core/*`, `src/runtime/repo-lock.ts`, `src/runtime/event-store.ts`, `src/drivers/fake.ts`.
3. Implement `src/server/*` and minimal `src/client/*`, build `lib/index.js` + `lib/client.js`, and pass `tests/core-invariants.test.ts`.

## Active ADRs
- None yet.

## Unverified
- All real CLI drivers and DSH host runtime smoke tests (to be verified in M2–M6).
