# Phase 6D.4 — AI diagnostics and restart-safe accounting

Date: November 27, 2026. Implementation complete; controlled activation and live acceptance remain pending approval. No live Gemini request, service restart, public transaction, deployment, commit or push was performed during this remediation.

## Findings and scope

The original 10:35 WAT failure cannot be retrospectively assigned to a provider timeout, truncated output, schema validation or routing failure: the previous runtime did not retain the required sanitized telemetry. The generic response was an observability defect, not proof that Gemini was unavailable. The following usage rejection originated in application accounting; its precise historical counter cannot be reconstructed. This implementation exposes the specific counter and retry interval rather than guessing.

Read-only OS/process inspection found the Windows boot time was **10:40:49.500 WAT**, later than the recorded bot start at **10:22:39.370 WAT** and both manual acceptance attempts. This explains the disappearance of API, bot and Hardhat processes. The reboot initiator is unknown. No application listeners were found on ports 3000, 3103 or 8545; the remaining Node process belonged to the environment host. No unrelated process was stopped and no service was started.

The six remediation areas are typed failure diagnostics, actionable user errors, specific quota messages, durable accounting, cost-free usage inspection/configuration visibility, and regression coverage. Invoice signing, contract identity, RPC verification, notification authorization and deterministic commands retain their existing controls.

## Diagnostics and user feedback

`ai-diagnostics.ts` emits a fixed allowlist: random request reference, stage, code, elapsed milliseconds, HTTP status, recognized finish reason, numeric input/output/reasoning-token counts, wire-attempt/response flags and quota reason. Runtime filtering discards arbitrary metadata. Prompts, model response bodies, provider URLs, credentials, Telegram IDs and invoice descriptions are not logged. Logging failure cannot trigger another provider request.

`ai-provider.ts` distinguishes input rejection, capacity, transport failure, deadline, HTTP rejection, truncation, refusal, tool calls, invalid envelope, invalid JSON, schema failure, sensitive output and unavailable accounting. Backend and unknown-intent failures have separate routing diagnostics. Telegram replies identify safe failure categories and a correlation reference, while preserving deterministic command fallbacks. Invalid model output still cannot prepare an invoice or execute a tool.

Rate messages distinguish user minute/day, global admissions/day, provider minute/rolling day/token budget/cooldown and capacity limits. They include a retry interval and command alternatives. `/ai_usage` works only in private chat and reads local counters without contacting Google. `/help` documents it. Startup emits allowlisted non-secret configuration values to identify the loaded profile, model, deadline, output cap, retries and accounting mode.

The existing **8,000 ms deadline, 512 output-token cap and zero Gemini retries remain unchanged**. No evidence justifies increasing these settings. Deadlines include reservation time; hung or late responses retain physical concurrency occupancy until settling and cannot cause refunds or automatic resend.

## Durable allowance

The Gemini-free worker now requires a separate initialized SQLite ledger, defaulting to `apps/bot/data/ai-usage.sqlite`; `AI_USAGE_DB_PATH` accepts an absolute `.sqlite` path. It does not use or migrate the invoice database. Missing, corrupt, empty, unrelated or incompatible existing storage fails closed instead of silently granting a new budget. AI-disabled mode does not require the ledger. Generic non-Gemini profiles retain their previous in-memory accounting.

The ledger uses WAL, a bounded busy timeout, integrity/schema validation and atomic immediate transactions. Admissions, pre-wire reservations, outcomes, cooldown and a monotonic clock watermark survive worker restarts. User identifiers are HMAC-derived with a local random salt; no raw user/chat identifiers, prompts or secrets are retained. Reservation precedes fetch and is never automatically refunded. A crash, timeout, lost outcome write or ambiguous transport result remains counted. Two competing connections cannot reserve the same available capacity. Only dedicated ledger rows older than seven days are cleaned up; invoice/payment records and grants are never targeted.

A **new**, gitignored ledger was explicitly initialized during this remediation. It contains two conservative historical reservations:

- The successful operator probe at 09:31:50.247 WAT, November 27.
- The ambiguous manual attempt reserved at 10:35:59.999 WAT, using the end of the reported minute conservatively.

Read-only verification found two ambiguous reservations and `PRAGMA integrity_check = ok`. With the ten-request rolling 24-hour cap, **eight provider requests remain in the original testing window**. Reservations expire naturally at their respective timestamps the next day; restarting or clearing conversation context does not reset them. This is application accounting, not an authoritative Google project quota query. No additional request was consumed here.

Limits remain one user admission/minute, five/user UTC day, ten global admissions/UTC day, at most one provider request/rolling minute, ten provider requests/rolling 24 hours, conservative token reservations and no retries. Provider 429 responses persist a conservative 24-hour cooldown. Historical user identity was not available: the ambiguous admission conservatively counts against each user's current daily allowance, initially leaving four user admissions that day. Global admissions and actual wire requests are reported separately.

The successful historical probe is marked conservative/ambiguous in the ledger because its original reservation was imported rather than observed by this process; this is not a claim that its documented HTTP 200 result failed.

`ai:usage:init` is an operator-only, new-path initializer requiring both historical epoch timestamps. It refuses existing paths. **Do not rerun initialization, remove the ledger, or change its path to reset allowance.** The existing local ledger is already initialized. Missing/damaged storage requires recovery and approval, not automatic creation. Keep the ledger and SQLite companions private and use SQLite-consistent backup when a future running worker needs backup.

## Files changed in this remediation

- New bot sources: `ai-diagnostics.ts`, `ai-usage.ts`, `ai-usage-init.ts`.
- Updated bot sources: `ai-provider.ts`, `ai-assistant.ts`, `gemini-free.ts`, `bot.ts`, `config.ts`, `worker.ts`.
- New tests: `apps/bot/test/ai-diagnostics.test.ts` (21 cases).
- Bot package script, example environment templates, `.gitignore`, README pointers and this report.
- New private runtime artifact: `apps/bot/data/ai-usage.sqlite`, excluded from Git.

Other Phase 6C/6D changes already present in the working tree remain uncommitted. No populated environment file, existing invoice database, backup or recovery file was modified. `.checkpoint/phase6d2-rollback` is preserved. Temporary check logs and security reports are ignored generated artifacts.

## Validation

| Component | Tests passing | Typecheck | Build |
| --- | ---: | --- | --- |
| Contracts | 77 | Pass | Pass |
| API | 156 | Pass | Pass |
| Bot | 105 | Pass | Pass |
| Signing interface | 196 | Pass | Pass |
| **Total** | **534** | **All pass** | **All pass** |

The contracts suite includes the isolated Phase 5 invoice-to-payment test with receipt proofs, incorrect/duplicate payments and restart-safe alerts. Its ephemeral simulated chain does not contact or alter a running Hardhat service or public network. The runner reports an existing Hardhat `network.connect()` deprecation warning.

New mocked tests cover typed provider failures, truncated output, schema rejection, diagnostic redaction, specific limit/retry messages, unchanged payload budgets, timeouts, late responses, unavailable ledgers, lost outcome writes, crash/reopen accounting, competing connections, persisted cooldown, clock rollback, UTC-day versus rolling-day boundaries, anonymous historical admissions, malformed storage and cost-free usage reads. No test sends a live Gemini request.

The final secret/path/history scan reviewed 161 proposed project files and 223 historical Git blobs: zero secret findings, zero sensitive proposed paths, zero sensitive historical paths and zero staged files. It checks credential patterns, local credential matches without printing values, private-key markers and valid English BIP-39 phrases. The usage database and its WAL/SHM companions are confirmed ignored. `git diff --check` passed; Git emitted only line-ending normalization notices. This scan reduces risk but cannot prove the absence of every possible secret format.

Fresh read-only npm audits succeeded after retrying outside the restricted network sandbox. API, bot and web each reported zero vulnerabilities. Contract tooling still reports five high-severity package findings tracing to the existing Zod advisory [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5): Zod and its Hardhat/plugin dependents. This is the already documented F12 tooling issue, not five independent new vulnerabilities. No dependency or lockfile was changed. Keep contract tooling isolated from untrusted workloads and plan a separately validated compatible upstream update; npm's major-version/downgrade suggestions were not applied.

## Controlled activation and acceptance — approval required

1. Approve a coordinated startup separately. No service is currently claimed healthy by this report. Review non-secret configuration and existing backups first.
2. Preserve the authoritative invoice database from Phase 6D.3: `apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`. Do not use a convenience startup profile that selects an older database. Follow the prior recovery document for explicit configuration and consistent backup.
3. Keep the initialized AI ledger at its current path. Retain Gemini free-tier confirmation, the existing allowlisted model, zero retries and conservative limits. Do not run another operator probe or silently switch models.
4. Start and verify the API first, then approve/start one bot instance. Confirm Testnet readiness, receipt verification and ledger-backed startup diagnostics before manual AI testing. Cloud polling remains disabled. Hardhat must not be restarted or reset as part of this activation.
5. Use `/network`, `/help` and private `/ai_usage` first. They require no Gemini request. Confirm the remaining allowance and no competing bot instance.
6. With live testing explicitly approved, send one synthetic natural-language network question. Inspect its sanitized request reference, stage, HTTP status, finish reason and token counts. Check `/ai_usage` again. Do not retry automatically.
7. If output truncation or timeout is now evidenced, propose a targeted model/payload/budget adjustment for approval. If output succeeds but routing fails, use the backend-specific reference. Keep invoice confirmation mandatory and do not submit a blockchain transaction during AI acceptance.

## Remaining limitations

The historical Gemini failure remains unconfirmed; new telemetry can diagnose a future approved attempt, not reconstruct missing output. Allowance storage is local and requires persistent disk across machine replacement. A future cloud bot needs approved persistent worker storage before Gemini activation; the existing cloud configuration does not provision it. No paid resource was created. HMAC identifiers are pseudonymous, so filesystem access must remain restricted. Context remains bounded and in memory; drafts expire on restart while usage persists. Application free-tier limits cannot prevent billing if an operator changes the external Google billing account; retain the free-tier account and never configure a paid fallback.
