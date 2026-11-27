# Phase 6D.2 — Live probe passed; activation stopped and services rolled back

Historical result: the subsequent [Phase 6D.3 recovery](PHASE6D3-RPC-RECOVERY.md) diagnosed the startup integration defects and completed a controlled activation. Consult that report for the current runtime/database; retain the recovery files described here.

27 November 2026, Africa/Lagos (UTC+1). **The requested upgraded AI runtime is not active.** One synthetic Gemini request passed, but the upgraded bot's Testnet startup gate failed during RPC timeouts. In accordance with the explicit stop/rollback instruction, AI was disabled and the stable cloud-ready service runtime was restored. Do not begin natural-language Telegram acceptance yet.

## Actual results

| Step | Result |
|---|---|
| Local key/config validation | Key present in ignored `apps/bot/.env.local`; adapter configuration validated without exposing it |
| Google documentation | Exact identifier `gemini-3.5-flash-lite`, free standard text tier and structured-output support confirmed in official documentation |
| Original service drain | Bot PID 17680 and API PID 37408 received isolated-console Ctrl+C and exited; no force kill |
| Backup | Consistent SQLite backup and manifest verified; restored to a new copy before migration |
| Migration | Phase 6C additive tables initialized on the restored copy; every pre-existing table's row count/content hash and authorization count preserved |
| Temporary activation | Enabled only local AI settings; existing key and all unrelated credentials preserved |
| Live Gemini | Exactly one synthetic request, HTTP 200, strict Zod-validated `HELP`; no retries or fallback |
| Updated builds | API/web typecheck and build passed; bot check passed with 84 tests and build/typecheck |
| Updated API | Started on port 3000; initial health/readiness/network/contract checks passed |
| Updated bot | Refused startup when `/api/network` verification encountered RPC timeout; no active upgraded poller resulted |
| Rollback | Original bot environment restored with both AI flags false; stable checkpoint built in an isolated directory and launched against a verified rollback copy |
| Current deterministic flow | Live-API-backed command handlers passed, including receipt-verified paid status and duplicate-payment warning; replies captured locally, not sent to Telegram |
| Current polling | One local stable bot process, long-polling startup observed, no webhook configured |

The first backup preparation encountered a missing `backups` parent directory, before any backup/migration began. The ignored parent was created; backup, checksum, restore and content verification subsequently passed before migration. Tooling/sandbox build-resolution issues were corrected without relaxing application validation.

## Live Gemini evidence and cost boundary

The live probe ran at **09:31:50 WAT / 08:31:50 UTC**, using `gemini-3.5-flash-lite` at Google's official OpenAI-compatible Chat Completions endpoint. Only the synthetic text “Help with a synthetic demo.” and the fixed classifier instructions/schema were submitted. No customer invoice, wallet/private key, Telegram identity, bot token, transaction record or authorization grant was submitted.

Authentication, model availability and strict structured-output parsing passed with HTTP 200 and intent `HELP`. There was **one wire request**, zero retries and no model/provider switch. Google billing and quotas are based on the user's confirmation: Free tier, 15 RPM, 250000 TPM, 500 RPD. No billing link, prepayment, paid upgrade or account configuration change was performed. A key cannot independently prove account billing status; no billing-console audit was conducted.

The conservative operational budget was ten global requests. **Nine remain within the 24 hours following this probe**, assuming no subsequent use. The probe expires from that window at 09:31:50 WAT on 28 November 2026. Each user's five-request allowance was not consumed by this operator probe. Project headroom is **at most 499 of the confirmed 500 RPD**, assuming no other project use; actual remaining project quota was not independently queried and follows Google's Pacific reset schedule.

A small source safeguard was added so a future upgraded worker can seed its process-local budget from `AI_GEMINI_PRIOR_REQUEST_AT`, preserving this probe's timestamp instead of silently resetting to ten requests at launch. Two new tests verify nine remaining requests, original expiry, stale seeds and invalid/future timestamp rejection. The temporary seed/config changes were rolled back with the saved environment after startup failure. Reapply the probe timestamp from the protected activation state only during a separately approved retry; do not make a replacement probe automatically. Ordinary process usage counters still are not durable across arbitrary restarts.

Official sources reviewed: [model identifier/capabilities](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite), [free-tier pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite), [OpenAI-compatible structured output](https://ai.google.dev/gemini-api/docs/openai#structured-output). Google's unpaid-data-use limitations from Phase 6D.1 still apply; live synthetic compatibility is not acceptance for confidential customer processing.

## Migration and preservation

Original database: `apps/api/data/invoices-testnet.sqlite`, retained untouched as the pre-upgrade source.

Verified pre-upgrade backup/manifest:

`backups/phase6d2-2026-11-27T08-23-17-993Z/before-phase6c.sqlite`

Migrated candidate, retained but **not the current authoritative runtime DB**:

`apps/api/data/invoices-testnet-phase6c-2026-11-27T08-23-17-993Z.sqlite`

A second consistent backup preserves the migrated copy:

`backups/phase6d2-migrated-copy-1795770026213.sqlite`

All backups have companion `.manifest.json` files. They are ignored sensitive local artifacts, not public deployment records. Keep each database/manifest pair together and restrict access; no off-host upload or encryption was performed.

Verified preserved original records:

| Category | Before | After migration | Stable recovery verification |
|---|---:|---:|---|
| Invoice rows | 3 | 3 | Preserved |
| Submitted transaction rows | 3 | 3 | Preserved |
| Merchant-authorized invoice | 1 | 1 | Preserved |
| Legacy notification row | 1 | 1 | Preserved, `sent` |

The migrated outbox contains one terminal `sent` job, no pending/ambiguous work. Six reliability tables and associated indexes were added; existing invoice JSON, routing/subscription/authorization data, submitted hashes and notification rows passed full per-table hash/count comparison. Successful schema migration alone was not used as payment proof. The existing paid invoice was separately verified through the API's on-chain receipt path.

Before stable rollback, the migrated DB was backed up and the original-table hash/count comparison was repeated **after draining the upgraded API**. No newer invoice, grant or delivery outcome would be lost by using the verified pre-upgrade snapshot. Both source and migrated copies were preserved, with no down-migration or table deletion. Had newer authoritative records existed, rollback to that snapshot would have been refused.

## Startup blocker and rollback

Upgraded API PID 20128 initially passed readiness, exact chain/contract identity and confirmation checks. Upgraded bot startup at 08:42:44 UTC was followed by sanitized API `RPC_TIMEOUT` / HTTP 504 at 08:42:55 UTC. Its startup gate refused to poll. AI flags were then restored to `false` immediately.

An AI-disabled recovery start encountered the same gate failure, with another API timeout at 08:51:30 UTC. A final readiness-gated recovery launcher refused before starting another bot when verification did not complete. No further Gemini request occurred. Direct bounded chain-ID requests to RPC 4 and RPC 5 both returned chain 1983, approximately 1002 ms and 1517 ms respectively; these establish point-in-time availability, not continuous reliability.

Confirmed blocker: the upgraded startup path could not reliably complete verified API/RPC work within its existing deadlines. **The exact internal cause remains unconfirmed.** A plausible application issue is that cold runtime identity/failover validation adds sequential RPC work inside the network endpoint's 10-second service deadline; provider latency/transient failures may also contribute. No trace sufficient to attribute every timeout to one endpoint or prove that hypothesis was collected. No verification or deadline protection was bypassed or weakened to force activation.

Following the requested rollback, checkpoint `feb726384c4d74aa9b29ad8189ae13eb1116b2b4` (`v0.6.0-cloud-ready`) was exported and built under `.checkpoint/phase6d2-rollback`, without checking out over the working tree. Existing locked dependencies are referenced through workspace-local junctions. A new verified legacy-compatible DB copy was restored there. The upgraded API exited gracefully; the stable API prefers independently startup-verified RPC 5, retaining RPC 4 as its existing startup backup. This runtime has Phase 6A/6B behavior; the Phase 6C runtime failover/outbox and Phase 6D assistant are **not active after rollback**. Their source and migrated DB remain available for a future approved upgrade.

## Current service state

| Service | PID | Status |
|---|---:|---|
| Stable Testnet API | 23972 | Running, `http://127.0.0.1:3000`; health/readiness/network/config passed |
| Stable deterministic Telegram bot | 684 | Running, long-polling startup observed; AI unavailable in this stable runtime |
| Existing Hardhat | 19324 | Original process retained on port 8545; not reset or signalled |

Verified identity remains chain **1983**, contract **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, deployment block **9943672**, minimum confirmations **2**, experimental local compatibility **false**.

**The current authoritative database is:**

`.checkpoint/phase6d2-rollback/apps/api/data/invoices-testnet.sqlite`

**Do not delete or clean `.checkpoint/phase6d2-rollback` while these services use it.** This is an isolated emergency recovery runtime, not a permanent deployment layout. Do not restart the normal working-tree `start:testnet` API against its older default DB: that would select another data history. Any future upgrade/migration must start from the authoritative recovery DB, preserving any records subsequently accepted there, not blindly reuse the older migrated candidate or pre-upgrade backup.

Ignored operational launchers/state/logs are under `.checkpoint/phase6d2-*`; they contain no literal keys in commands or source, but the saved environment rollback file is sensitive and must remain ignored/protected. Do not commit these artifacts. New stable services were started hidden. There is one observed local bot polling process and no configured webhook; this does not prove that an unrelated remote process could never use the same token.

The restored `apps/bot/.env.local` has `AI_ENABLED=false` and `AI_GEMINI_FREE_TIER_CONFIRMED=false`; its key and all unrelated credentials are preserved. Cloud polling was never enabled. Prepared Render maintenance/polling/AI flags remain unchanged.

## Verification performed

- New bot source: typecheck, build and **84 tests passed**, including two probe-budget carry-over regressions. Previous component counts remain API 150, web 196, contracts 77, yielding 507 current tests when combined; those unchanged suites were **not rerun in full during this activation**.
- API and web: typechecks/builds passed. Isolated stable API/bot/web recovery builds also passed.
- API health, readiness, network, contract identity, SQLite integrity and original-record preservation passed on the recovered runtime.
- Telegram authentication (`getMe`) and absence of webhook (`getWebhookInfo`) passed. No test `sendMessage` call was made.
- `/start`, `/help`, `/network`, `/balance`, `/invoice` usage-only, `/invoice_status` and `/payment` handlers were executed against the live API with synthetic update metadata and replies captured locally. No new invoice was prepared. The existing paid invoice returned verified paid status; `/payment` said not to pay again.
- No public blockchain transaction, contract modification, redeployment, Mainnet access, Render deployment, cloud polling activation, Git commit or push occurred.
- Final source/history security scanning included the locally configured AI credential as an in-memory comparison value: 155 eligible files, zero secret findings or sensitive paths. Credentials, SQLite backups and the recovery runtime remain ignored; no files are staged. Git whitespace checks passed.

## Manual checks and remaining approval

Safe checks now: send `/help`, `/network`, `/balance <development public address>`, `/invoice_status <existing invoiceId>` and `/payment <existing invoiceId>` in your normal private Telegram chat. Confirm chain 1983 and the prior paid invoice. Do not create/pay/sign a new invoice as part of this recovery check.

**Natural-language AI acceptance is blocked until a separately approved activation retry.** First investigate the upgraded cold-readiness/startup deadline failure using isolated/read-only tests and a bounded startup design that preserves verification. Then coordinate another protected upgrade from the current authoritative recovery DB, restore the precise Gemini 3.5 settings and remaining allowance, and start only one upgraded worker. Do not automatically repeat the already successful live probe or switch models.

After that approval and successful upgraded startup, use only synthetic data. Wait at least 61 seconds between AI requests; verify network/balance facts against deterministic commands, draft a complete invoice, inspect the summary, cancel/edit and reject an old confirmation code, then explicitly confirm once and verify duplicate confirmation cannot prepare again. Opening a signing link read-only is enough. No public transaction is authorized by this checklist. Preserve the nine-request remainder while the original probe remains in its 24-hour window.

**Stopped after recovery. AI activation is incomplete, with services restored for deterministic manual checks.**
