# Verification & Capability Matrix (`docs/validation.md`)

> Honest evidence policy:
> - **Tested (Mock/Fixture)**: Verified by automated unit/integration tests using fakes or recorded CLI fixtures.
> - **Live-Verified (Windows)**: Executed end-to-end against real installed binary / DSH runtime on this machine.
> - **Unverified**: Not yet executed against real external service/CLI on this machine.

## Milestone Verification Summary
- **M1 (`m1-foundation`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 0 violations, TS typecheck server+client, `build.mjs` -> `lib/index.js` + `lib/client.js`, `tests/core-invariants.test.ts` 6/6 pass).
- **M2 (`m2-worktree-drivers`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 0 violations, TS typecheck, build, `tests/core-invariants.test.ts` 6/6 + `tests/dsh-cwd-guard.test.ts` 1/1 + `tests/git-worktree-cas.test.ts` 2/2 = 9/9 pass).
- **M3 (`m3-routing-resilience-ui`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 11 client files 0 violations, TS typecheck, build, `tests/recovery-hmr.test.ts` 4/4 -> 13/13 total pass).
- **M4 (`m4-drivers-workflows-portable`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 0 violations, TS typecheck, build, `drivers-contract.test.ts` 2/2 + `security-portable.test.ts` 3/3 -> 18/18 total pass; SSRF, `.acbundle` zip-slip, and 4-encoding secret zero-leak verified).
- **M5 (`m5-providers-skills-notify`)**: `npm run check` passed (ESLint 0 errors, `check:terms` 12 client files 0 violations, TS typecheck, build, `providers-skills-notify.test.ts` 3/3 -> 21/21 total pass; origin-bound secret block, skill backup/restore, HMAC-SHA256 webhook + OneBot/Feishu outbox dedup verified).
- **M6 (`m6-market-release`)**: `npm run market:index`, `npm run doctor` (observed `git 2.56.0`, `Node v26.13.0`, `agy 1.5.16`, `qwen 1.0.0-preview.1`), and `npm run check` passed (22/22 pass; `npm pack` + real DSH `pnpm.cjs --ignore-scripts` install + zero deps/scripts + real DSH `app.asar` `parseMarketIndex` & `readPackageDocument` + JSDOM React 18 mount + SSE first-frame <1s + hot catalog update verified).

## Worker Driver Capability Matrix
| Driver | Binary / Adapter | Discovery | Headless Execution | Live Stream | Quota/Failure Fixture | Status |
|---|---|---|---|---|---|---|
| `fake` | Built-in FakeWorkerDriver | N/A | Tested (M1) | Tested (M1) | Simulated | Tested (Mock/Fixture) |
| `dsh` | DSH `ctx.subagents` (Paths A & B) | Scanner `ctx.llm` Tested (M3) | Mocked (`cwd` guard Tested M2) | Pending | Pending | Tested (Mock/Fixture) |
| `codex` | `codex exec --json` | Local resolver Tested (M2) | Mocked args (`--add-dir mainRepo` omitted, Tested M2) | Fixture JSONL Tested (M2) | Pending | Tested (Mock/Fixture; Live LLM Unverified) |
| `claude` | `claude -p --output-format stream-json` | Scanner profile ready | Argv `--strict-mcp-config` + `--permission-mode` Tested (M4) | Stream JSON parser Tested (M4) | Pending | Tested (Mock/Fixture; Live LLM Unverified) |
| `grok` | `grok -p --output-format streaming-json` | Scanner profile ready | Argv `--offline --no-mcp` Tested (M4) | Generic stream parser Tested (M4) | Pending | Tested (Mock/Fixture; Live LLM Unverified) |
| `agy` | `agy -p --output-format stream-json` | Scanner profile ready | Fake shim `exit 0` Tested (M4) | Generic stream parser Tested (M4) | Empty-response exit-0 failure Tested (M4) | Tested (Mock/Fixture; Live LLM Unverified) |
| `qwen` | `qwen` headless | Scanner profile ready | Profile args defined | Generic stream parser | Pending | Mock/Contract Only (Live LLM Unverified) |
| `opencode` | `opencode run --format json` / `acp` | Scanner profile ready | Profile args defined | Generic stream parser | Pending | Mock/Contract Only (Live LLM Unverified) |
| `gemini` | `gemini -p --output-format stream-json` | Scanner profile ready | Profile args defined | Generic stream parser | Pending | Mock/Contract Only (Live LLM Unverified) |
| `pi` | `pi --mode json` / `pi-acp` | Scanner profile ready | Profile args defined | Generic stream parser | Pending | Mock/Contract Only (Live LLM Unverified) |
| `acp` | Generic stdio JSON-RPC ACP (`dsh --profile acp`) | Binary resolver ready | Mock ACP stdio handshake Tested (M4) | `session/update` stream Tested (M4) | Error RPC handled | Tested (Mock/Fixture; Live LLM Unverified) |
