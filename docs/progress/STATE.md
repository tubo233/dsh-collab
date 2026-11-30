# Development State

Updated: 2026-11-30 10:52　By: Execution Model
Current Milestone: M2 Worktree CAS & Primary Drivers　Branch: m2-worktree-drivers
Last Green Commit: (M1 committed on m1-foundation; `npm run check` 6/6 pass)
Spec Blob Hash: 765a22b27f0447a3af48b95d3f0acaef1a9efba1

## In Progress
- Implementing M2: `src/runtime/worktree.ts`, `src/runtime/verify.ts`, `src/drivers/process-tree.ts`, `src/drivers/dsh-subagent.ts` (Paths A & B + `cwd` fallback guard), `src/drivers/codex.ts`, and M2 verification tests.

## Next
1. Implement `worktree.ts` (dirty-repo 3-way handling, non-Git shared-serial fallback, `.collab-node/**` hard exclusion, detached candidate merge + `git update-ref` CAS publish).
2. Implement `verify.ts` (shell-free `{cmd, args[]}`, stripped env, symlink/junction realpath escape check, `protectedPaths` drift, in-step cross-family `review`).
3. Implement `process-tree.ts`, `dsh-subagent.ts` (`cwd` guard), and `codex.ts`, and pass `tests/dsh-cwd-guard.test.ts` + `tests/git-worktree-cas.test.ts`.

## Active ADRs
- None yet.

## Unverified
- Real DSH subagent activation, real Codex/Claude/Grok/AGY CLI headless runs, and DSH Desktop live UI mount (M2–M6).
