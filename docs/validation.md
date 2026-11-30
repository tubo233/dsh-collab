# Verification & Capability Matrix (`docs/validation.md`)

> Honest evidence policy:
> - **Tested (Mock/Fixture)**: Verified by automated unit/integration tests using fakes or recorded CLI fixtures.
> - **Live-Verified (Windows)**: Executed end-to-end against real installed binary / DSH runtime on this machine.
> - **Unverified**: Not yet executed against real external service/CLI on this machine.

## Milestone Verification Summary
- Pending M1 initialization.

## Worker Driver Capability Matrix
| Driver | Binary / Adapter | Discovery | Headless Execution | Live Stream | Quota/Failure Fixture | Status |
|---|---|---|---|---|---|---|
| `fake` | Built-in FakeWorkerDriver | N/A | N/A | N/A | Simulated | Pending M1 |
| `dsh` | DSH `ctx.subagents` (Paths A & B) | Pending | Pending | Pending | Pending | Unverified |
| `codex` | `codex exec --json` | Pending | Pending | Pending | Pending | Unverified |
| `claude` | `claude -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `grok` | `grok -p --output-format streaming-json` | Pending | Pending | Pending | Pending | Unverified |
| `agy` | `agy -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `qwen` | `qwen` headless | Pending | Pending | Pending | Pending | Unverified |
| `opencode` | `opencode run --format json` / `acp` | Pending | Pending | Pending | Pending | Unverified |
| `gemini` | `gemini -p --output-format stream-json` | Pending | Pending | Pending | Pending | Unverified |
| `pi` | `pi --mode json` / `pi-acp` | Pending | Pending | Pending | Pending | Unverified |
| `acp` | Generic stdio JSON-RPC ACP (`dsh --profile acp`) | Pending | Pending | Pending | Pending | Unverified |
