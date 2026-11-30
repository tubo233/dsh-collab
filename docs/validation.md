# Verification & Capability Matrix (`docs/validation.md`)

> Honest evidence policy:
> - **Tested (Mock/Fixture)**: Verified by automated unit/integration tests using fakes or recorded CLI fixtures.
> - **Live-Verified (Windows)**: Executed end-to-end against real installed binary / DSH runtime on this machine.
> - **Unverified**: Not yet executed against real external service/CLI on this machine.

## Milestone Verification Summary
- **M1 (`m1-foundation`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 0 violations, TS typecheck server+client, `build.mjs` -> `lib/index.js` + `lib/client.js`, `tests/core-invariants.test.ts` 6/6 pass).
- **M2 (`m2-worktree-drivers`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 0 violations, TS typecheck, build, `tests/core-invariants.test.ts` 6/6 + `tests/dsh-cwd-guard.test.ts` 1/1 + `tests/git-worktree-cas.test.ts` 2/2 = 9/9 pass).
- **M3 (`m3-routing-resilience-ui`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 11 client files 0 violations, TS typecheck, build, `tests/recovery-hmr.test.ts` 4/4 -> 13/13 total pass).

## Worker Driver Capability Matrix
| Driver | Binary / Adapter | Discovery | Headless Execution | Live Stream | Quota/Failure Fixture | Status |
|---|---|---|---|---|---|---|
| `fake` | Built-in FakeWorkerDriver | N/A | Tested (M1) | Tested (M1) | Simulated | Tested (Mock/Fixture) |
| `dsh` | DSH `ctx.subagents` (Paths A & B) | Pending | Mocked (`cwd` guard Tested M2) | Pending | Pending | Tested (Mock/Fixture) |
| `codex` | `codex exec --json` | Local resolver Tested (M2) | Mocked args (`--add-dir mainRepo` omitted, Tested M2) | Fixture JSONL Tested (M2) | Pending | Tested (Mock/Fixture; Live LLM Unverified) |
| `claude` | `claude -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `grok` | `grok -p --output-format streaming-json` | Pending | Pending | Pending | Pending | Unverified |
| `agy` | `agy -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `qwen` | `qwen` headless | Pending | Pending | Pending | Pending | Unverified |
| `opencode` | `opencode run --format json` / `acp` | Pending | Pending | Pending | Pending | Unverified |
| `gemini` | `gemini -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `pi` | `pi --mode json` / `pi-acp` | Pending | Pending | Pending | Pending | Unverified |
| `acp` | Generic stdio JSON-RPC ACP (`dsh --profile acp`) | Pending | Pending | Pending | Pending | Unverified |
