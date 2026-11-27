# Phase 6D.5 — Controlled local activation

November 27, 2026, Africa/Lagos. **API and Gemini-enabled bot activated; manual AI acceptance pending.** No automated live Gemini request was made. This report supersedes the stopped-service status recorded in Phase 6D.4.

## Preservation and preflight

Read-only process inventory before startup found only the environment's unrelated Node process, with no existing project API, bot or Hardhat process. No process was stopped. Hardhat was neither started nor reset.

The authoritative database was selected from the prior successful cutover state, not a default startup filename:

`apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`

SQLite integrity and deployment identity passed. Existing counts before startup: three invoices, three submitted transactions, one notification, one invoice-security marker, one outbox entry, one scan cursor and one monitor cursor; zero delivery attempts, worker leases, event hints or monitor failures. The existing paid invoice and merchant authorization were retained. No restore, empty-database initialization or migration was necessary.

Consistent pre-start backups were created in the new ignored directory:

`backups/phase6d5-2026-11-27T11-09-05-560Z/`

- `invoices.sqlite`: SQLite online backup; checksum manifest, integrity, supported schema and logical-content equality verified.
- `ai-usage.sqlite`: SQLite online backup; integrity and usage-status equality verified, with a separate checksum manifest.

All prior databases, backups and `.checkpoint/phase6d2-rollback` remain preserved. The initialized AI ledger at `apps/bot/data/ai-usage.sqlite` was retained. No quota was reset or refunded. Its two historical conservative reservations leave **eight rolling-24-hour wire requests** in the original testing window. Anonymous historical admission accounting remains conservative as documented in Phase 6D.4.

## Independent read-only RPC checks

Both official RPC endpoints verified chain 1983, exact configured runtime bytecode hash, successful deployment receipt/address/block, canonical deployment anchor and matching genesis hash. No signing or transaction-submission method was called.

| Check latency, ms | RPC5 | RPC4 |
| --- | ---: | ---: |
| Chain ID | 3543 | 2988 |
| Block number | 3984 | 3002 |
| Contract code | 4981 | 983 |
| Deployment receipt | 1467 | 1020 |
| Deployment anchor | 606 | 837 |
| Genesis | 932 | 513 |

Observed heads were 10003874 and 10003878, respectively, from sequential samples. RPC5 remains primary and RPC4 backup for this activation. Existing runtime identity, canonical-evidence, deadline, concurrency and failover protections remain unchanged.

## Activated services

| Service | PID | Started, WAT | Status |
| --- | ---: | --- | --- |
| Testnet API | 10496 | 12:09:56 | Running on `http://127.0.0.1:3000` |
| Local Telegram bot | 13664 | 12:10:37 | Long-polling startup observed; Gemini enabled |
| Hardhat | — | — | Not running; left untouched |

These are detached hidden local Node processes. Parent launcher processes have exited normally. A later process inventory confirmed both service PIDs alive and no competing local API/bot. Telegram authentication succeeded, webhook URL is empty, and no 409/polling-startup conflict was observed. Local singleton inspection cannot prove that no unrelated remote installation holds a copy of the token. Cloud polling was not enabled.

API acceptance gates before bot launch:

| Gate | HTTP | Duration, ms |
| --- | ---: | ---: |
| `/health` | 200 | 54 |
| `/ready` | 200 | 2422 |
| `/api/network` | 200 | 1723 |
| `/api/invoice-config` | 200 | 6 |
| Existing paid invoice status and canonical receipt proof | 200 | 13539 |

Verified identity: chain **1983**, contract **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, start block **9943672**, minimum two confirmations. The existing invoice returned verified paid status with creation and payment evidence. Experimental local compatibility remains disabled. The API database passed integrity/deployment inspection again after command checks; the notification outbox remains one terminal `sent` entry.

API and bot builds were rerun successfully before launch. The preceding full baseline remains **534 passing tests**; this activation did not rerun the full test suite or change application code.

## AI configuration and deterministic verification

The running startup diagnostic confirms Gemini-free, `gemini-3.5-flash-lite`, durable accounting, 8000 ms timeout, 512 maximum output tokens, zero retries, one user request/minute, five/user day and ten/global day. No model, timeout, output budget, credentials, populated environment file or free-tier policy was changed. Deployment private-key/seed variables were excluded from spawned application environments; provider credentials remain server-side.

Verified `/start`, `/help`, `/ai_usage`, `/network`, `/balance`, `/invoice` usage-only, `/invoice_status` and `/payment` by dispatching synthetic Telegram updates through existing handlers against the live API. Replies were captured locally, not sent as Telegram messages. A fail-fast provider stub ensured these checks could not invoke Gemini. `/payment` recognized the paid invoice and warned not to pay again. No invoice was prepared.

After verification: **zero model calls**, **eight provider requests remaining**, unchanged admission counters and zero new AI diagnostic request events. `/ai_usage` is local accounting, not an external Google quota query. Reservations naturally expire; these figures describe the original acceptance window, not a permanent quota setting.

## Diagnostic and operational locations

- `.checkpoint/phase6d5-api-stdout.log`
- `.checkpoint/phase6d5-api-stderr.log`
- `.checkpoint/phase6d5-bot-stdout.log` — allowlisted `ai_configuration` and subsequent sanitized `ai_request` JSON events.
- `.checkpoint/phase6d5-bot-stderr.log` — startup/polling failure messages, if any.
- `.checkpoint/phase6d5-state.json` — private operational state, PIDs, backup paths and verification metadata.
- `.checkpoint/phase6d5-activation.mjs` and `.checkpoint/phase6d5-verify-bot.mjs` — ignored operational helpers; do not rerun startup modes over running services.

Logs/state/backups remain private ignored artifacts. Share only sanitized diagnostic fields, not full environment/process dumps or database contents. Future startup must explicitly select the authoritative database and existing usage ledger; the default legacy `start:testnet` API profile can select stale data. Do not delete/reset the ledger to recover quota.

If a later runtime failure occurs, preserve these databases and backups, inspect sanitized diagnostics and follow the Phase 6D.3/6D.4 recovery procedure. Do not overwrite current data with a pre-start backup that predates new activity. No rollback was required during this activation.

## Manual acceptance — operator next step

1. In a private Telegram conversation, send `/ai_usage` and `/network`. Both are deterministic and consume no Gemini request.
2. Send **one** natural-language question: `Which network is this?`
3. Capture the response. If it fails, retain its request reference; inspect the corresponding sanitized `ai_request` event for stage/code, HTTP status, finish reason and numeric token counts. Do not retry or alter budgets automatically.
4. Send `/ai_usage` again. If one provider request was attempted, the expected remaining allowance is seven, subject to natural window expiry. Failed or ambiguous attempts remain counted.
5. Report the result before further AI turns, model changes, service restarts or blockchain signing.

No paid resource, automated AI request, public blockchain transaction, contract change, deployment, cloud polling activation, Git commit or push occurred. Manual live natural-language acceptance is intentionally unverified until the operator performs it.

## Subsequently approved single live synthetic acceptance

At **14:19:53 WAT on November 27, 2026**, the operator's subsequent explicit authorization was used for exactly one live Gemini request: `Which network is this?` The earlier no-automated-request statements describe activation, before this additional authorization.

Before the request, API PID 10496 and bot PID 13664 were alive, no competing local bot process was found, API health/readiness returned 200, and chain/contract checks passed. Telegram authentication/webhook checks passed and the existing polling startup log showed no conflict. The ledger showed eight requests remaining. One preceding preflight stopped during Telegram connectivity verification with **zero Gemini calls**; bounded Telegram-only diagnosis subsequently returned HTTP 200 for both authentication and webhook reads. The original transient Telegram failure's exact transport cause was not retained. Resuming read-only preflight did not retry an AI request.

The synthetic update was dispatched through the existing Telegram bot message handler, real assistant and configured provider, with the reply captured locally. No test Telegram message was sent, no second poller was started, and no service was restarted. A one-wire-request guard plus the persistent reservation prevented automatic Gemini retries or fallback. No prompts beyond the approved synthetic question and existing classifier instructions were sent.

| Result | Observed value |
| --- | --- |
| Gemini HTTP status | **200** |
| Time to response headers | 1501 ms |
| Provider operation duration, including body/validation | **1702 ms** |
| Bot handler duration, including verified backend response | **3013 ms** |
| Finish reason | **stop** |
| Input tokens | **187** |
| Output tokens | **49** |
| Reasoning tokens | Not reported; not assumed zero |
| Structured intent | **GET_NETWORK_INFORMATION** |
| Strict intent validation | **Passed** |
| Backend comparison | **Exact match** |
| Gemini wire calls / retries | **1 / 0** |
| Remaining rolling-window allowance | **7** |

The reply was:

```text
QIE Testnet
Chain ID: 1983
Native currency: QIE
```

It came from the verified API after intent classification; Gemini was not trusted to supply blockchain facts. The sanitized diagnostic reference is `a442e658-ee15-489f-b208-c81b14d89fff`, with `stage=done`, `code=OK`, `wireAttempted=true` and `responseReceived=true`. Final read-only inspection found ledger integrity `ok`, three total historical/current reservations, and this request persisted as `succeeded / OK`. Both service PIDs remained alive.

Acceptance-specific private diagnostic artifacts:

- `.checkpoint/phase6d5-live-one-diagnostics.jsonl` — sanitized provider diagnostic.
- `.checkpoint/phase6d5-live-one-result.json` — safe timings, validation, response comparison and accounting results.
- `.checkpoint/phase6d5-live-preflight-blocked.json` — preserved initial preflight result with zero wire calls.

These are separate from the running worker's stdout because the synthetic update used a local acceptance harness. Delivery of a natural-language reply through the real Telegram chat remains a distinct manual UI check. No timeout, model, output budget, free-tier configuration or counter was adjusted. The successful run does not establish the historical Phase 6D.4 failure's cause. No targeted model fix is indicated by this successful sample; retain current settings and inspect diagnostics if future traffic fails. Stop here pending further approval; do not send another AI request automatically.
