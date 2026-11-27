# Phase 6D.3 — RPC startup diagnosis and controlled activation

27 November 2026, Africa/Lagos. **Controlled activation succeeded.** The updated Testnet API and Gemini-enabled local bot are running. No Gemini request was issued during diagnosis, validation or cutover; the earlier successful probe is carried into the worker budget. Manual Telegram AI acceptance remains pending.

## Root cause

The checkpoint API and Phase 6C API performed different amounts of work inside inherited budgets:

| Path | Working checkpoint | Original Phase 6C integration |
|---|---|---|
| Network request | Direct read-only chain-ID request inside the business deadline | Lazy managed-provider selection could first perform full identity/checkpoint validation inside that same deadline |
| Readiness | Chain and runtime-code verification, normally two reads | Full cold identity selection, canonical checkpoint, chain/code verification and postflight checks |
| Readiness allowance | Four seconds, eight guarded calls | Still four seconds/eight calls despite requiring at least nine calls with an existing checkpoint |

Two defects were established:

1. **Cold readiness could not fit its inherited work allowance.** With a known checkpoint, five identity probes + one canonical checkpoint read + two chain/code reads + one final checkpoint read require nine guarded calls. A deterministic regression reproduces failure with eight calls and success with the complete allowance. Live cold readiness also returned false after 4016 ms, while its trace showed verification still in progress. This was an integration-budget error, not evidence of an invalid chain or contract.
2. **The short network/balance business timer included endpoint preparation.** `BlockchainService` started its ten-second timer before `ReliableRpc` selected and fully verified a cold endpoint. Independent RPC4 identity-stage timings summed to about 14.97 seconds, before the business read/postflight. That workload could legitimately trigger the HTTP 504 `RPC_TIMEOUT` seen in Phase 6D.2. RPC5 was faster in this sample but had variable latency. A latency-controlled regression demonstrates the old nesting problem and successful separated preparation with the same overall limit.

The exact packet-by-packet sequence of the historical Phase 6D.2 timeout cannot be reconstructed from its sanitized logs. The structural defects above are confirmed in code/tests; the old live cold-network sample on RPC5 completed in 6889 ms, so the timeout is latency-dependent rather than an unconditional network failure. The readiness budget defect is independently reproducible. No concurrency exhaustion, identity disagreement or circuit-breaker rejection was observed in the diagnostic run; these remain legitimate fail-closed conditions under other failures.

A related cache error was found: every endpoint selection refreshed `checked`, even when identity validation was skipped. Continuous hot traffic could indefinitely postpone the documented sixty-second identity revalidation. This was corrected rather than using a longer/laxer cache to hide startup latency.

## Independent read-only RPC measurements

Single samples, milliseconds, not availability guarantees. Transport timeout was configured to 5000 ms; observed high-level wall time includes provider/connection initialization and scheduling, so a stage can exceed that transport setting. The enclosing runtime operation remains independently deadline-bounded. No RPC signing/submission method was used.

| Verified stage | RPC4 | RPC5 |
|---|---:|---:|
| Chain ID 1983 | 6070 | 3538 |
| Latest block number | 628 | 519 |
| Configured contract runtime bytecode/hash | 2464 | 563 |
| Successful deployment receipt / recorded block hash | 1334 | 546 |
| Canonical deployment block anchor | 4520 | 559 |
| Genesis block | 582 | 545 |

All independent stages passed and genesis hashes matched. The managed-provider run additionally checked the exact deployment transaction/address/height/code and pinned canonical checkpoint using the unchanged Phase 6C verification logic. Existing contract identity remains chain **1983**, contract **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, deployment block **9943672**, two confirmations. RPC5 was selected as primary for this local activation, with official RPC4 as the existing verified backup.

Original managed-provider startup warmup took 4781 ms in the diagnostic run. Logs contain only stage names, durations and sanitized outcomes, without RPC payloads, credentials, invoice contents or model data.

## Targeted fixes

- Added `ReliableRpc.prepare()`, usable only inside an existing pinned operation session. The managed network/balance adapter prepares identity/checkpoint evidence **before** starting its short business-read timer.
- Preparation, business reads and canonical postflight still share the existing Phase 6A overall deadline and call accounting. No new nested allowance, business replay, endpoint switch during a transaction-proof read, or unlimited queue was introduced.
- Server readiness now uses the **already configured** operation deadline (20 seconds here) and at most `min(32, MAX_RPC_CALLS_PER_OPERATION)` guarded calls, matching the full verification workload. It remains single-flight/cached. The legacy/local un-managed readiness defaults remain unchanged.
- Startup warmup also uses the configured operation deadline/call ceiling instead of a separate hardcoded allowance.
- Identity validation timestamps change only after actual validation; ordinary traffic no longer renews them.

The per-transport and network/balance business timeout remains **10000 ms** in this local profile. The global operation deadline remains **20000 ms**, shared RPC concurrency **8**, normal operation call ceiling **120**, endpoint cooldown **10 seconds**, identity TTL **60 seconds**, one explicit transient retry per pinned session, and disagreement/quarantine rules remain intact. No deadline, receipt requirement, code hash, deployment identity, merchant authorization or Phase 6A abuse limit was bypassed. This is a separation/alignment of verification stages, not a blanket timeout increase.

## Regression tests and builds

| Component | Typecheck | Build | Tests |
|---|---|---|---:|
| API | PASS | PASS | 156 |
| Bot | PASS | PASS | 84 |
| Web | PASS | PASS | 196 |
| Contracts, including isolated invoice/payment integration | PASS | PASS | 77 |
| **Total** | | | **513 passed, zero failed** |

All four suites were run for this phase. Contract tests use the explicitly in-memory `hardhatMainnet` chain 31337; the existing Hardhat node was not accessed/reset for them. The pre-existing network.connect deprecation warning is non-failing. No additional model call was required by any test.

Six new regressions cover: cold readiness's nine-call requirement; slow identity preparation outside the business timer but inside the parent deadline; unchanged slow-business timeout; parent expiry preventing subsequent business work; mismatched deployment evidence failing readiness; and hot traffic not extending the identity cache. Existing failover, disagreement, reorg, concurrency, timeout, authorization, outbox and payment-proof tests still pass.

Final source/history scanning covered 156 eligible files, including in-memory comparison against configured credentials: zero secret findings or sensitive paths. Git whitespace checks passed; nothing is staged. Local environment/rollback files, SQLite copies and backup pairs remain ignored. Solidity and public deployment records have no diff.

## Isolated validation before stopping recovery services

The authoritative Phase 6D.2 recovery database was consistently backed up while the recovery services continued running. A new disposable candidate was restored and additively migrated, with full existing-table hash/count comparisons. The fixed API was launched on **127.0.0.1:3103**, separate from the working port 3000. No bot or AI provider request was started for this stage.

| Isolated check | HTTP | Duration |
|---|---:|---:|
| Health | 200 | 193 ms |
| Initial readiness | 200 | 2327 ms |
| Network | 200 | 1190 ms |
| Contract configuration | 200 | 6 ms |
| Existing paid invoice, including receipt proof | 200 | 6768 ms |
| Readiness after >60 seconds of identity-cache expiry | 200 | 17525 ms |
| Network after fresh cold verification | 200 | 1519 ms |
| Existing paid invoice re-verification | 200 | 7019 ms |

Observed process-spawn-to-listening time was approximately **7068 ms**, measured from the startup log file timestamp. The cold readiness check performed full verification inside the existing twenty-second operation limit. Its variable latency is material; future slower/unavailable endpoints can still correctly cause readiness failure.

Only after all isolated gates and automated checks passed were the recovery bot/API gracefully stopped. The isolated API was also stopped; no listener remains on port 3103. Isolated/recovery files and every prior backup were preserved.

## Controlled cutover and preservation

Recovery bot PID **684** was drained before recovery API PID **23972**, using isolated-console Ctrl+C after exact process/parent/console membership validation. No force kill or broad process-name termination was used. Hardhat PID **19324** was excluded and retained.

A **fresh** post-drain consistent backup was made from the then-current authoritative recovery DB; the earlier isolated copy was not promoted over possibly newer records. A new cutover copy was restored, verified and migrated. Existing invoice, submitted transaction, notification, security-marker and worker-lease tables passed full before/after hash/count comparison.

| Existing records | Count preserved |
|---|---:|
| Invoices, including embedded merchant authorization/routing fields | 3 |
| Submitted transaction records | 3 |
| Notification history | 1, `sent` |
| Verified-invoice security marker | 1 |
| Worker leases | 0 |

The previously verified merchant authorization remains intact. The new outbox retains the existing notification as terminal `sent` history; final checks found no pending/ambiguous resend. No invoice preparation or payment was performed by verification.

Fresh backup/manifest:

`backups/phase6d3-cutover-2026-11-27T09-22-16-912Z/before.sqlite`

**Current authoritative database:**

`apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`

Preserved recovery source:

`.checkpoint/phase6d2-rollback/apps/api/data/invoices-testnet.sqlite`

Preserved isolated candidate:

`apps/api/data/invoices-testnet-phase6d3-isolate-2026-11-27T09-16-02-322Z.sqlite`

No source database, recovery file or backup was deleted or overwritten. Backup pairs are sensitive ignored local artifacts; no cloud/off-host backup upload was made. Future recovery must use the **current authoritative cutover DB**, not a stale pre-cutover copy if any new records have since been accepted.

## Production-port gates and current status

The cutover API's observed spawn-to-listening time was approximately **7729 ms**. Before AI enablement, these port-3000 gates passed:

| Check | HTTP | Duration |
|---|---:|---:|
| Health | 200 | 42 ms |
| Readiness | 200 | 1703 ms |
| Network / chain 1983 | 200 | 1274 ms |
| Contract configuration | 200 | 6 ms |
| Existing paid invoice / canonical receipt proof | 200 | 7195 ms |

Only after those checks passed were the existing local Gemini settings enabled, preserving the API key and all unrelated credentials. Model is **gemini-3.5-flash-lite**, user limits **1/minute, 5/day**, global cap **10**, retries **0**, project quotas per the existing user attestation **15 RPM / 250000 TPM / 500 RPD**. The original probe timestamp was restored via `AI_GEMINI_PRIOR_REQUEST_AT=1795768310247`.

| Process | PID | State |
|---|---:|---|
| Updated Testnet API | 36808 | Listening on 127.0.0.1:3000; Phase 6C runtime active |
| Updated local Telegram bot | 10540 | Long-polling startup observed; Gemini assistant enabled |
| Existing Hardhat | 19324 | Still listening on 127.0.0.1:8545; untouched |

There is one observed local bot polling process, no webhook, no observed startup block/409 conflict, and no isolated listener. This does not establish global ownership against an unrelated remote token copy. Existing local singleton operating rules and cloud lease controls remain in place; cloud polling was not enabled.

Final verification used actual Telegram authentication/webhook reads and deterministic command handlers backed by the live API, with replies captured locally: `/start`, `/help`, `/network`, `/balance`, `/invoice` usage-only, `/invoice_status` and `/payment`. The existing paid invoice was receipt-verified, and payment instructions warned not to pay again. No test Telegram message or invoice preparation was sent. Natural-language prompts were deliberately not invoked.

### Important future restart rule

Current services use ignored, reviewable operational launchers `.checkpoint/phase6d3-service.mjs` and state `.checkpoint/phase6d3-state.json`. Preserve them and the Phase 6D.2 recovery directory. The normal API `start:testnet` launcher still pins its old default database path; **do not use it to restart this active data history**. A future approved restart must explicitly set `INVOICE_DB_PATH` to the current authoritative file and retain the verified Testnet profile, or use the reviewed operational launcher. The bot's normal `start:testnet` profile loads its enabled ignored `.env.local` correctly. No restart is requested now.

## AI allowance and manual acceptance

**No additional Gemini request was issued by Phase 6D.3.** The one Phase 6D.2 probe remains counted, leaving **nine application requests before manual traffic** in its original twenty-four-hour window, until 09:31:50 WAT on 28 November 2026. The operator probe did not consume a Telegram user's five-turn allowance. Actual shared Google project headroom is not independently queried here.

The prior-probe seed survives these controlled restarts. Ordinary later user/global counters remain process-local; after manual use, do not restart to reset quotas. Any subsequent restart needs verified usage accounting or conservative suspension for the remainder of the window. This phase does not add a distributed/durable AI usage ledger. Google project Free/unbilled status is based on the user's confirmation; no billing activation, model switch or paid request occurred.

Manual private-chat checklist, using only synthetic descriptions and designated development public wallets:

1. Run `/help`, `/network`, `/balance <development address>` and `/invoice_status <known invoiceId>` first; these consume no AI requests.
2. Ask “Which network is this?” and compare the answer with `/network`. This consumes one AI turn.
3. Wait at least **61 seconds**, then provide one complete synthetic invoice request: merchant public address, `0.001 QIE`, description `Demo design`, expiration `60 minutes`. Verify the summary, chain and exact UTC expiry. No preparation should occur before `/confirm`.
4. `/cancel` that draft and verify its old `/confirm <code>` cannot prepare. Neither command uses AI.
5. Wait at least 61 seconds before another natural-language request. Create a new complete draft and explicitly `/confirm <new code>` once. Repeat the code: there must be no second preparation. Preparation remains unsigned and not on chain; do not sign or broadcast.
6. After another 61 seconds, ask for the new invoice status and compare with `/invoice_status`. It should remain prepared until a separately authorized merchant wallet transaction. Optionally test a payment-link request as your fifth AI turn; a prepared invoice must not be presented as payable.
7. Report sanitized successes/failures. Never send real secrets/customer data, deliberately exhaust quota, raise limits to bypass the test budget, or sign/pay as part of this checklist.

## Files changed and remaining risks

Application changes: `apps/api/src/rpc-reliability.ts`, `src/blockchain/service.ts`, `src/readiness.ts`, `src/server.ts`; regression coverage in `apps/api/test/reliability.test.ts`. This report and historical-status pointers were added. Operational helpers, environment rollback copy, logs, SQLite copies and backups remain ignored.

No contract source/deployment identity, fee-selection logic, wallet approval path, public transaction, Mainnet/cloud configuration, paid resource, Git commit or push was changed/performed. Local Gemini flags were enabled only after the cutover gates passed. Cloud maintenance remains enabled and cloud polling/AI defaults remain disabled in prepared Render configuration.

Remaining risks: official RPC latency/availability can still exceed the unchanged overall deadline; failover does not make a single operation replayable. Readiness may fail closed under outage/load. Exactly-once Telegram delivery remains impossible; ambiguous outcomes still require conservative reconciliation. Live natural-language extraction/confirmation acceptance is pending. Persistent SQLite/off-host backup and single-worker limitations from earlier phases remain. Stop here for manual Telegram acceptance; do not perform another model probe or transaction automatically.
