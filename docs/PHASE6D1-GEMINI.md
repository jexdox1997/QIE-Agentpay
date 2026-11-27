# Phase 6D.1 — Gemini free-tier preparation (not activated)

Reviewed on 27 November 2026. Baseline: Phase 6D, 492 passing tests. No real model request, billing change, populated environment edit, database migration, service restart, deployment or Git publication was performed.

## Official Google findings and activation blockers

Google documents its OpenAI-compatible base URL as `https://generativelanguage.googleapis.com/v1beta/openai/`, bearer-key authentication and JSON-schema structured output. Our direct-fetch adapter needs the **full endpoint** ending `chat/completions`, not the SDK base URL. The compatibility layer is beta. [Google compatibility guide](https://ai.google.dev/gemini-api/docs/openai).

The official model page lists `gemini-2.5-flash-lite` with structured outputs and free text input/output, **but now restricts 2.5 access to prior active users**. A newly created key/project may not qualify. It is not deprecated; this does not establish access for this user's project. [Google 2.5 Flash-Lite model/access page](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-lite).

Google's pricing also lists free standard text input/output for `gemini-3.5-flash-lite`. It is the explicitly selectable alternative for a new project; no automatic switch is implemented. Other models, paid tiers, tools, images, grounding and caching are outside this profile. Model access and free pricing must be rechecked before activation. [Google pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite), [3.5 Flash-Lite model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite).

Google's current rate-limit page directs users to **their project's active AI Studio quotas**. RPM, input TPM and RPD are project-wide, not per key; RPD resets at midnight Pacific time. Do not assume historical 15 RPM/1000 RPD limits. The user's current quota, remaining headroom, billing state and model eligibility have not been inspected, so activation remains gated. [Google rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).

The model, endpoint and counters alone cannot prove a $0 bill. Use a dedicated **unbilled Free-tier project**, do not link billing/prepay/upgrade, and verify its status in AI Studio. An API key contains no reliable billing-tier proof. The runtime flag below is an operator attestation, not a billing API verification or monetary guarantee. If free access is absent, keep AI disabled; do not resolve it by enabling billing. [Google billing](https://ai.google.dev/gemini-api/docs/billing), [project/key setup](https://ai.google.dev/gemini-api/docs/api-key).

## Implementation

- Added the explicit `gemini-free` profile with an exact official endpoint and allowlist of two reviewed free-tier text model names. `gemini-2.5-flash-lite` remains the default preference; `gemini-3.5-flash-lite` requires deliberate configuration. Model aliases/proxies/other models are rejected. The adapter never discovers or selects a fallback model, even on 403/404/quota errors.
- Kept the existing strict JSON schema, bounded message/response sizes, completion-token limit, timeout and Zod validation. Google may ignore schema string-length constraints; local Zod limits remain mandatory. [Google schema support](https://ai.google.dev/gemini-api/docs/structured-output).
- Omitted OpenAI-specific `store:false` for Gemini: it is not a Google zero-retention control. For 2.5, use Google's documented `reasoning_effort:none`; 3.5 omits that unsupported thinking-off setting. Existing `max_completion_tokens:512` and strict `response_format` remain. No speculative fee/wallet/RPC workaround was added. Live compatibility, extraction quality and quota remain unverified until separately approved acceptance.
- Accept Gemini's absent/null/empty-array `tool_calls` as no tool invocation; any nonempty tool call, refusal, truncation, unknown field, malformed or oversized result still fails closed. No model tools are sent.
- Added detection of Google-style API keys accidentally pasted into chat. No raw provider errors, prompts, responses or credentials are logged.
- Existing commands, invoice confirmation, precise amount validation, chain/merchant checks, signing-link generation, notification authorization and Phase 6A–6C protections are preserved.

## Conservative limits

| Scope | Gemini profile |
|---|---|
| Per user | At most 1 classification/minute and 5/UTC day, across chats |
| Global wire requests | At most 1 per rolling 60 seconds and 10 per rolling 24 hours; configurable daily cap can be lower |
| Retries / fallback | Zero retries; no model/provider fallback |
| Completion tokens | At most 512 |
| Input/context | Existing 1200 input characters, 600 draft characters, 8192 complete request bytes |
| Token admission | Conservatively reserves `2 × request UTF-8 bytes + output cap + 256` against entered TPM; this is a planning estimate, not Google's tokenizer |
| HTTP 429 | Opens a 24-hour process-local circuit; immediate deterministic-command guidance, no automated retry |
| Physical model concurrency | Existing maximum two; minute admission normally permits only one fresh request |

Failed/ambiguous wire attempts count against admission. Clock rollback cannot reset the wire budget. Sliding 24-hour accounting avoids a burst at a Pacific/UTC reset boundary. Google still authoritatively enforces actual quotas and may reject below advertised capacity; shared project usage can exhaust quota earlier.

Enabled mode requires an explicit free-project attestation and entered quota RPM ≥1, RPD ≥the configured daily cap, TPM ≥32768. These are **minimum admission requirements for this conservative profile**, not claims about Google's actual grants. Enter the actual selected-model project quotas, not made-up values. Verify remaining project headroom too; for a smaller remaining RPD choose a smaller daily cap or leave AI disabled. Use this project exclusively for this demo where possible.

Counters and the circuit are process-local and reset on worker restart; they are not a persistent quota service. `/cancel` and `/reset` do not reset usage. Before any restart/model switch, inspect usage/headroom for the whole project; a new key does not reset Google's quota. If an earlier 429 is unresolved, wait for provider quota recovery rather than restarting to evade the circuit. Keep one worker. A genuinely unbilled project/provider enforcement, not these memory counters, is the essential $0 boundary.

## Exact local key/configuration instructions — manual only

**Edit `apps/bot/.env.local` locally in your editor. Do not send the key in chat, paste it into a command, or put it in a template, README, API environment or browser configuration.** This file is already ignored by `.gitignore`. Preserve all existing `BOT_API_TOKEN`, Telegram credentials and service settings; merge/edit AI entries without duplicating keys or overwriting the file. Do not copy a template over the populated file.

Documentation-only template: `apps/bot/gemini.env.example`.

Use this initial configuration, which intentionally remains disabled:

```dotenv
AI_ENABLED=false
AI_PROVIDER=gemini-free
AI_PROVIDER_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
AI_MODEL=gemini-2.5-flash-lite
AI_API_KEY=YOUR_GEMINI_KEY_INSERTED_LOCALLY_ONLY
AI_TIMEOUT_MS=8000
AI_MAX_OUTPUT_TOKENS=512
AI_MAX_RETRIES=0
AI_USER_PER_MINUTE=1
AI_USER_PER_DAY=5
AI_GLOBAL_PER_DAY=10
AI_GEMINI_FREE_TIER_CONFIRMED=false
AI_GEMINI_QUOTA_RPM=0
AI_GEMINI_QUOTA_RPD=0
AI_GEMINI_QUOTA_TPM=0
```

If your **new project** lacks legacy 2.5 access, explicitly change only `AI_MODEL=gemini-3.5-flash-lite` after checking its free-tier access and quotas. Do not add both model names or configure fallback. If neither is available free, stop with deterministic commands working.

Replace the three zero quota fields with the actual selected-model limits from AI Studio, and ensure sufficient remaining budget for this process. Leave `AI_GEMINI_FREE_TIER_CONFIRMED=false` and `AI_ENABLED=false` until activation approval. After that approval and eligibility/privacy checks, manually set the two flags to `true`. Values below the enforced minimum fail startup instead of silently relaxing controls. No paid billing is needed or authorized.

The existing `dev:testnet` / `start:testnet` bot launchers load `.env.local` first, then `.env`, without overwriting existing process variables. Avoid conflicting inherited `AI_*` variables in the eventual new terminal; do not print `Env:` or configuration objects to diagnose them. Do not use plain `start` expecting it to read `.env.local` automatically. Cloud AI and polling remain disabled and this is not a cloud activation procedure.

Safe checks (print paths only, never contents):

```powershell
git check-ignore -- apps/bot/.env.local
git ls-files -- apps/bot/.env.local
```

The first should list the ignored path; the second must print nothing. If it is tracked, stop before entering the key. Review Git staging separately before any future checkpoint; do not use blanket `git add .` with populated configuration.

## Free-tier privacy and retention

For unpaid service use, Google can use submitted content/responses to improve products and humans may review them; its terms say not to submit sensitive, confidential or personal information. No universal numeric free text-retention period was established by the reviewed terms. The 30-day grounding retention clause is not a general chat-retention promise; this app sends no grounding tools. Free access must not be represented as private or zero-retention. Regional and age restrictions also apply, including the stated paid-service requirement when making clients available in the EEA/UK/Switzerland. Review eligibility before widening access. [Google additional terms](https://ai.google.dev/gemini-api/terms).

Use **synthetic descriptions and designated development public addresses only**, not customer names, contact data, actual commercial invoices, real financial circumstances or confidential records. Public addresses may still be linkable personal data. This $0 profile is appropriate for a controlled eligible-adult test, not unrestricted public processing of real customer payment data. Privacy acceptance is required before activation; this phase adds no age/location enforcement. Telegram user/chat identifiers, invoice IDs, API/bot tokens, balances, receipts and authorization grants are not sent to the model by the assistant. Secret screening is defense in depth and cannot detect every disguised disclosure.

## Coordinated local API/bot upgrade — future approval required

**Do not run these operational steps now.** Phase 6C changes the internal notification protocol and adds tables on API initialization. Upgrading only the bot against an old API is unsafe. First obtain approval for a maintenance window, protected backup, restored-copy migration, API/bot restarts and later live AI requests. No blockchain transaction is needed for this procedure.

1. Confirm the exact current database path and software version through the operator's protected configuration. The normal Testnet profile uses `apps/api/data/invoices-testnet.sqlite`; do not assume this without checking locally. Record current public deployment identity: chain 1983, contract `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`, start block 9943672.
2. Build all candidate components before the window. Keep AI disabled. Preserve matching Phase 6C API and bot source/builds. Do not stop Hardhat or unrelated services.
3. Under the approved window, stop/drain the old Telegram worker and stop new invoice/authorization writes. Wait for physical Telegram sends to settle; unresolved sends are ambiguous, not safe-to-retry failures. Stop the old API only after drain. Never allow old/new pollers to overlap. Cloud polling remains disabled.
4. Use the candidate storage CLI to inspect the actual source, make a consistent backup/manifest pair, verify it, and restore to a **new, absent destination**. Keep the original frozen and untouched. Example future commands from repository root, with uniquely chosen protected paths:

```powershell
$sourceDb = 'C:\PROTECTED\actual-source.sqlite'
$backupDb = 'C:\PROTECTED\backups\testnet-before-6c-UNIQUE.sqlite'
$candidateDb = 'C:\PROTECTED\testnet-6c-copy-UNIQUE.sqlite'
npm.cmd --prefix apps/api run db:inspect -- --source $sourceDb
npm.cmd --prefix apps/api run db:backup -- --source $sourceDb --destination $backupDb
npm.cmd --prefix apps/api run db:verify -- --source $backupDb
npm.cmd --prefix apps/api run db:restore -- --source $backupDb --destination $candidateDb
npm.cmd --prefix apps/api run db:inspect -- --source $candidateDb
```

Stop after any nonzero exit. Never use an existing destination, delete sidecars, copy only a live main SQLite file, or run restore over the source. Keep backup/manifest together with restricted access; they contain private routing/authorization data. Migration legitimately changes the restored file's pre-migration checksum; afterward inspect it and create a new backup rather than comparing it to an old manifest.

5. Initialize the candidate **copy** with the upgraded API, with no bot active or client traffic. This triggers the tested additive Phase 6C migration: six outbox/index/cursor tables; sent history stays terminal; legacy sending/unknown claims become ambiguous/review-required, not automatically resent. Existing invoice JSON, grants, submitted hashes and notification fences must be preserved. If already migrated, initialization is idempotent. Use the candidate inspector to check integrity and protected before/after comparisons, including grant/notification preservation, before allowing traffic.
6. **Important launcher constraint:** `start:testnet`/`dev:testnet` for the API pins its normal database path, ignoring an alternate `INVOICE_DB_PATH`. Do not use it for restored-copy validation. A future approved isolated terminal can run the generic compiled server with explicit Testnet identity and the absolute candidate path:

```powershell
# Future maintenance-window terminal only; no secrets in these commands.
$env:CHAIN_ID='1983'
$env:QIE_RPC_URL='https://rpc4testnet.qie.digital/'
$env:CONTRACT_ADDRESS='0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4'
$env:CONTRACT_START_BLOCK='9943672'
$env:INVOICE_CONFIRMATIONS='2'
$env:INVOICE_DB_PATH=$candidateDb
$env:HOST='127.0.0.1'
$env:PORT='3000'
$env:WEB_ORIGIN='http://127.0.0.1:3000'
node --env-file-if-exists=apps/api/.env --env-file-if-exists=apps/api/.env.local apps/api/dist/server.js
```

Use a clean non-cloud terminal; inherited conflicting production/cloud/compatibility settings must not leak into this local profile. The generic runtime still verifies fixed Testnet chain, code, deployment anchors and failover evidence. Explicit process variables above override env-file values. Retain the original shared BOT_API_TOKEN from ignored files. The bot expects API port 3000. A `$candidateDb` chosen in another terminal must be explicitly set to the same absolute path here. This startup is a write/migration and requires separate approval.

7. Check `/health`, `/ready`, `/api/network`, `/api/invoice-config` and a known existing invoice read-only. Ensure prepared/unpaid/expired/paid status matches verified receipts. Stop for identity mismatch, unexpected counts/grants, DB corruption or RPC disagreement. Investigate ambiguous notifications with the authenticated paginated Phase 6C review endpoint; never reset states in SQL. Any resend/reconciliation with duplicate risk needs operator approval.
8. Once copy migration and reads are accepted, designate exactly **one** authoritative database path. Keep using the explicitly configured generic API if that path differs from the Testnet launcher's fixed path; do not accidentally revert to the original DB on a later restart. Freeze/archive the original under protection; no deletion or overwriting is required. Start the matching bot with AI still disabled:

```powershell
npm.cmd --prefix apps/bot run start:testnet
```

9. Verify deterministic commands and no duplicate alerts. Starting the bot can deliver queued verified alerts, so the restart approval must cover that operation. Only after separate live-AI approval, model/quota/privacy verification and manual key entry should AI be enabled and the bot restarted once more for acceptance. These are proposed actions, not actions already performed.

Rollback: freeze/drain the new worker and writers, back up the **current authoritative** DB, and keep AI disabled. Do not roll back to a stale pre-upgrade snapshot after newer preparations, grants or delivery outcomes were accepted. Older Phase 6B inspectors reject Phase 6C tables; use a compatible bridge release or stay in maintenance/reconcile. Never drop reliability tables, reset notification claims or run old/new workers simultaneously. Follow [Phase 6B storage procedures](PHASE6B-CLOUD.md) and [Phase 6C delivery/migration guarantees](PHASE6C-RELIABILITY.md).

## Manual live acceptance checklist — after separate approval

- In AI Studio, check the exact project is Free/unbilled, the selected model is accessible, quotas and remaining headroom meet the entered values, and no other process shares the quota. If 2.5 is inaccessible, explicitly choose the reviewed 3.5 free model; never enable billing to fix access.
- Approve the Google unpaid-data terms for a synthetic eligible-adult test. Enter the key only in ignored `apps/bot/.env.local`; never send it in Telegram or diagnostic output. Configure quota fields and attest only to verified facts.
- Complete the coordinated API/bot upgrade above with AI disabled first. Verify deterministic commands. Confirm no old poller remains.
- After live-AI approval, set `AI_ENABLED=true` and the free-tier attestation locally and restart only the approved worker. Wait **at least 61 seconds between natural-language requests**; allow at most five per user and ten globally per 24 hours in this profile.
- Ask for network information; compare with `/network`. Ask a development wallet balance; compare with `/balance`. All figures must come from the API.
- In one natural-language message provide the public merchant, exact amount `0.001`, synthetic description `Demo design`, and expiry `60 minutes`. Verify the complete summary, chain and UTC expiry. Do not confirm initially; no prepared invoice should exist from that draft.
- Test `/cancel`, an old code and session isolation. Then create a new complete draft, explicitly `/confirm <code>` once, and repeat it. There must be one unsigned prepared invoice and the configured signing link, no claim of on-chain creation. Opening the signing page read-only is sufficient; no signing/broadcast is authorized here.
- Check a known public invoice status/payment-link request against deterministic commands. Spread cases over days/users without bypassing quotas; don't raise caps merely to finish a checklist.
- Use only mocks/isolated tests for credential leakage, provider outages and quota exhaustion. Never paste a real key or deliberately exhaust a live project. If a natural 429/403/404 occurs, record only sanitized status/time and fall back to commands. Do not restart to evade limits, switch paid models or retry automatically.
- Record model, time, pass/fail and sanitized behavior without prompts, keys, personal data or DB exports. Live extraction quality and actual endpoint field compatibility are unproven until this checklist passes.

## Automated verification and files

New: `apps/bot/src/gemini-free.ts`, `apps/bot/test/gemini.test.ts`, `apps/bot/gemini.env.example`, this report.

Updated: bot `config.ts`, `worker.ts`, `ai-provider.ts`, `ai-assistant.ts`, `ai-safety.ts`, plus documentation pointers. No dependencies/lockfiles, API payment/security logic, Solidity, deployed identities or populated data changed in this phase.

Tests use mocked Gemini envelopes, HTTP statuses and clocks, never a real key or model endpoint. Coverage includes profile gates, two explicit free models, no fallback, bearer request shape, structured output, empty-vs-real tool calls, local string limits, quota windows/token estimates/clock rollback, 429 circuit, failed-attempt accounting, credential screening and deterministic guidance. All previous command/payment/proof/outbox tests remain required.

| Component | Typecheck | Build | Tests |
|---|---|---|---|
| API | PASS | PASS | 150 passed |
| Bot | PASS | PASS | 82 passed |
| Web | PASS | PASS | 196 passed |
| Contracts, including isolated invoice-to-payment integration | PASS | PASS | 77 passed |

**505 tests passed, zero failed** (13 added over Phase 6D). Executed API/bot/web `run check`; contract `run build`, `run typecheck` and `node node_modules/hardhat/dist/src/cli.js --network hardhatMainnet test nodejs` from `apps/contracts`. In this repository `hardhatMainnet` is isolated in-memory chain 31337, not public Mainnet. The existing non-failing network.connect deprecation warning remains.

The final source/history scan covered 154 eligible files with zero secret findings, zero sensitive paths and zero history-sensitive paths. Git whitespace checks passed; `.env.local` is ignored and untracked; no files are staged. Solidity and public deployment records have no diff. HEAD remains `feb726384c4d74aa9b29ad8189ae13eb1116b2b4`; existing uncommitted Phase 6C/6D work is preserved. Check logs and generated outputs remain ignored.

Cloud maintenance remains true; AI and cloud polling remain false. No live AI request, billing change, populated environment/database modification, migration, service restart, public transaction, deployment, commit or push occurred. Wait for approval before configuration activation, migration, restart or live AI requests. Remaining blockers are project-specific model/quota/unbilled status, privacy eligibility and approved operational/live acceptance.
