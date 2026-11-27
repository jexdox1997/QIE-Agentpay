# Phase 6D.6 — Final controlled AI acceptance

November 27, 2026, Africa/Lagos. **Final acceptance passed, including actual Telegram interaction reported by the operator and corroborated by live-worker diagnostics and persistent storage.** Exactly three additional provider requests were used: two automated synthetic requests and one operator-sent Telegram request. Four requests remain; no further model request is authorized.

## Preconditions and preservation

API PID **10496** and Telegram bot PID **13664** remained alive. Process inventory found no competing local API/bot, and Telegram authentication/webhook checks passed. Existing polling startup was observed without an error/conflict. API readiness and chain/contract verification passed: QIE Testnet **1983**, contract **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, with experimental Hardhat compatibility disabled.

The authoritative Phase 6D.3 cutover database was used:

`apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`

A fresh consistent backup was created and its manifest/integrity verified before any preparation:

`backups/phase6d6-2026-11-27T13-26-17-384Z/invoices.sqlite`

The existing usage ledger began with **seven requests remaining**. The same synthetic user identity used by the prior live network test was reused; identities were not rotated to evade quotas. Both user and global minute/day limits remained enforced. The second provider request began **61.223 seconds** after the first, after the persisted user/provider wait reached zero. Deterministic cancel/confirm operations consumed no provider requests.

The configured model remained `gemini-3.5-flash-lite`, Gemini-free profile, free-tier confirmation enabled, 8000 ms deadline, 512 output-token cap and zero retries. No billing, credentials, populated environment, quota, model or timeout settings changed.

## Live results

Both synthetic updates passed through the existing bot message middleware, real assistant and configured live Gemini adapter. Replies were captured locally, not sent as Telegram messages. The actual running bot was neither replaced nor restarted and no competing poller was launched.

Each request specified the public development merchant **0x745DEC0F5766fe154EFDeD735FC628023BF20863**, amount **0.001 QIE**, a synthetic description and an expiry of **60 minutes**.

| Result | Cancelled draft | Confirmed draft |
| --- | --- | --- |
| Start, WAT | 14:26:18.237 | 14:27:19.460 |
| Description | Phase6D6 cancelled synthetic invoice | Phase6D6 confirmed synthetic invoice |
| HTTP status | **200** | **200** |
| Provider duration | **1729 ms** | **1291 ms** |
| Full draft handler duration | 3234 ms | 3088 ms |
| Finish reason | **stop** | **stop** |
| Input / output tokens | **250 / 99** | **250 / 99** |
| Reasoning tokens | Not reported | Not reported |
| Strictly validated intent | **CREATE_INVOICE** | **CREATE_INVOICE** |
| Merchant, amount, description and expiry | Exact match | Exact match |

Both summaries clearly stated that the invoice was not prepared or created on chain and required an explicit `/confirm` code. The expiry was computed deterministically from the validated duration and shown as an absolute UTC timestamp. No API preparation occurred before explicit confirmation.

### Cancellation

The first draft was cancelled using `/cancel`. Reusing its prior confirmation code was rejected as stale/invalid. Database invoice count remained **three**, and no preparation API call was made. This proves cancellation discarded the draft without creating an invoice.

### Explicit confirmation and duplicate protection

The second draft was explicitly confirmed through the deterministic confirmation handler. Exactly **one** authenticated preparation API call occurred and produced exactly **one** new unsigned invoice preparation. Repeating confirmation with a new Telegram message ID and the same code was rejected; invoice count remained **four**. This exercises consumed confirmation protection rather than merely duplicate update-ID rejection.

Verified preparation:

- ID: `0xc26f0ecb93c9544f03930c211d6346074a4488b68cb6aa7cf34ae7b67e02f2fb`.
- Amount: `0.001 QIE`, exactly `1000000000000000` wei.
- Description: `Phase6D6 confirmed synthetic invoice`.
- Expiry: `2026-11-27T14:27:20.000Z` (15:27:20 WAT).
- Status: **prepared**, `confirmed=false`; no submitted transactions.
- Telegram notification authorization remains **false**.
- Signing link: `http://127.0.0.1:3000/wallet/#0xc26f0ecb93c9544f03930c211d6346074a4488b68cb6aa7cf34ae7b67e02f2fb`.

The unsigned transaction's `chainId`, sender, contract recipient, zero native value and calldata were independently checked. ABI decoding confirmed `createInvoice` with the exact generated ID, reviewed merchant, amount and expiry. The link origin/path/hash matched both the configured bot signing origin and backend preparation. A subsequent live API status read independently returned the same calldata and `prepared`, not on-chain confirmed. The signing interface link is supplied for review only; no wallet was connected by this test and no transaction was signed or broadcast.

All three prior invoice rows remained byte-for-byte unchanged. Both invoice and AI SQLite integrity checks returned `ok`. Before the reserved manual test, the usage ledger contained two historical ambiguous reservations and three successful provider requests in total, including the prior network question. **Five requests remain** in the original rolling-window allowance.

## Diagnostics and checks

The acceptance harness passed **19 live assertions**, covering startup identity, quotas, backup, details, review, cancellation, stale confirmation, no preparation before approval, unsigned calldata, safe links, duplicate rejection, prepared/on-chain distinction and preservation. These are live acceptance assertions; they do not change the preceding **534-test automated baseline**. No application source was changed in this phase, and the full test suite was not rerun.

Private ignored artifacts:

- `.checkpoint/phase6d6-result.json` — structured outcomes and accounting.
- `.checkpoint/phase6d6-diagnostics.jsonl` — allowlisted diagnostics.
- `.checkpoint/phase6d6-acceptance.mjs` — one-shot operational harness with a hard two-request cap and one-preparation cap.

Sanitized request references:

- `b57221bb-9820-4149-91c4-7c7ac0c7928f` — cancelled draft, `stage=done`, `code=OK`.
- `f8fe6dd5-7f15-48dc-b9cd-fb04e6a4ff83` — confirmed draft, `stage=done`, `code=OK`.

No raw provider output, secrets or real customer data was logged. The main bot's subsequent manual request diagnostics will appear in `.checkpoint/phase6d5-bot-stdout.log`; these locally captured harness diagnostics are separate.

Final source/history security scanning covered 163 proposed project files: zero secret findings, zero sensitive proposed paths and zero staged files. A subsequent usage/log read still showed five requests remaining and no live-worker AI events; the manual request had not yet occurred at that check.

## Actual Telegram acceptance — completed

The following procedure was completed by the operator in the actual private Telegram conversation. This evidence is distinct from locally dispatched synthetic updates.

1. In the real private Telegram chat, send `/ai_usage`. Wait until provider/user minute waits are zero. This command makes no model request.
2. Send exactly one natural-language message:

   `Create an invoice for 0.001 QIE to merchant 0x745DEC0F5766fe154EFDeD735FC628023BF20863, description "Manual final acceptance", expiring in 60 minutes.`

3. Verify merchant, amount, description, absolute UTC expiry, Testnet identity, explicit confirmation code and the warning that the invoice is not yet prepared/on chain.
4. Send `/cancel`; do not confirm or sign anything. Send `/ai_usage` again.
5. Share the replies/reference with the operator assistant for inspection of sanitized diagnostics, exact provider-request count and database preservation. If one provider request was attempted, the expected allowance is **four**, subject to natural window expiry. Do not retry a failed natural-language request or exceed the three-request phase cap.

The operator confirmed actual delivery, correct Testnet/merchant/amount/description, explicit confirmation, expiry `2026-11-27T14:41:09.000Z`, successful `/cancel` without confirmation, and a change from five to four remaining requests. The manual request was the third and final authorized Phase 6D.6 provider request. No retry, paid fallback or settings change occurred.

Independent post-manual verification on November 27:

| Evidence | Result |
| --- | --- |
| Live-worker diagnostic reference | `6ee18ebf-e237-4ea3-a8b9-da73444bcdb1` |
| HTTP / finish reason | **200 / stop** |
| Provider duration | **3033 ms** |
| Input / output tokens | **246 / 95** |
| Strict structured-output validation | **Passed**, `stage=done`, `code=OK` |
| Persistent attempt outcome | **succeeded / OK** |
| Remaining rolling-window provider requests | **4** |
| Invoice count | **4**, unchanged since the automated confirmed preparation |
| Preparations with description `Manual final acceptance` | **0** |
| Submitted transaction records | **3**, unchanged |
| Existing notification outbox | One terminal **sent** entry |
| Invoice and AI ledger integrity | Both **ok** |
| Prior invoice rows compared with pre-test backup | Unchanged |
| API health / readiness | **200 / 200**, 57 ms / 2632 ms |

The live-worker log does not store raw model output or an explicit intent name. `OK` confirms the strict intent validator accepted the output; the invoice-review summary delivered to the operator corroborates the `CREATE_INVOICE` route. No intent is inferred from an unvalidated raw response. Reasoning-token usage was not reported. Cancellation is corroborated by the operator's Telegram reply and absence of any new preparation; deterministic command text itself is deliberately not logged.

No signing/broadcasting API was invoked by these tests, the manual draft never reached preparation, and no new transaction hint was stored. This verifies absence of a transaction from this application flow, not unrelated activity by externally controlled wallets. The read-only verification made no Gemini request. API PID **10496** and bot PID **13664** remained alive. Sanitized verification metadata is retained privately in `.checkpoint/phase6d6-manual-verified.json`.

## Remaining gates

Manual Telegram transport/UI acceptance and final post-manual accounting are complete. Existing RPC latency, external Telegram transport and exactly-once notification limitations remain. Neither this successful sample nor the previous network sample reconstructs the old generic AI failure. Follow the new checkpoint proposal and zero-cost demo plan for the next approval gates; no publication or deployment is authorized by this report.

No public blockchain transaction, smart contract change, Hardhat action, service restart, database deletion, cloud deployment, Git commit or push occurred. Existing databases, backups and recovery files remain preserved. GitHub checkpoint and zero-cost public deployment require separate approval after final acceptance reporting.
