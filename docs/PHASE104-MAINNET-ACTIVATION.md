# Phase 10.4 — Controlled Mainnet application activation

**Subsequent acceptance passed:** [Phase 10.5](PHASE105-MAINNET-ACCEPTANCE.md) records the operator's successful MetaMask Mainnet invoice/payment/Telegram flow and independent RPC/database verification. Pending-acceptance statements below describe the earlier activation checkpoint.

**Activated November 28, 2026, approximately 10:50 WAT (Africa/Lagos).** Public security, readiness, deployment identity and deterministic bot checks passed. **No public blockchain transaction was signed/broadcast, no on-chain invoice/customer payment was made, and no Gemini request was sent during activation.** Existing contract regressions exercised disposable in-memory chains only. Nothing was committed, pushed or submitted to the hackathon.

## Active links and identity

- **Mainnet signing interface:** https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/
- **Telegram bot:** https://t.me/QIEAgentPayBot
- Network: **QIE Mainnet, chain 1990 / 0x7c6**, native QIE, 18 decimals.
- Contract: **`0xD3bE17242Db474B165E493A33f61cD4FFB674D92`**.
- Deployment/start block: **12230713**; required confirmations: **3**.
- RPC primary: **https://rpc1mainnet.qie.digital/**; backup: **https://rpc5mainnet.qie.digital/**.
- [Deployment manifest](../apps/contracts/deployments/mainnet.json), [deployment report](PHASE102-MAINNET-DEPLOYMENT.md), [funding report](PHASE103-MAINNET-FUNDING.md).

**Application activation is complete; actual Mainnet merchant creation, customer payment and Telegram payment-notification acceptance remain pending manual testing.** Do not label those transactions as already demonstrated. Native QIE Wallet Mainnet end-to-end acceptance also remains pending; MetaMask is the recommended first manual acceptance path because the prior Testnet E2E flow was verified with it.

The Quick Tunnel is temporary and has no uptime guarantee. Two previous allocations became invalid while their processes were still alive. Keep this distinction visible in submission materials. No paid resource, stable domain or unattended system service was created.

## Storage, backups and configuration isolation

Verified pre-activation backup:

`backups/phase104-2026-11-28T09-36-47-951Z/`

Fresh verified backup after gracefully draining the Testnet bot:

`backups/phase104-2026-11-28T09-46-13-190Z/`

Both contain consistent Testnet invoice SQLite and AI-ledger backups plus eight private configuration/state snapshots. Private backup directories have restricted Windows permissions; all backups/recovery files remain ignored and unserved. No populated environment file or existing database was overwritten.

| Data / binaries | Current location and policy |
| --- | --- |
| Authoritative Mainnet invoice DB | `apps/api/data/invoices-mainnet.sqlite` — newly initialized, persistent; invoice, authorization, outbox, cursor and delivery tables belong only to chain 1990 |
| Authoritative Testnet invoice DB | `apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite` — unchanged, not imported into Mainnet |
| Persistent AI ledger | `apps/bot/data/ai-usage.sqlite` — deliberately shared across network profiles so switching cannot reset or duplicate AI allowance |
| Disposable Mainnet validation DB | `.checkpoint/phase104-isolated/invoices-mainnet-preflight.sqlite` — one synthetic **unsigned** preparation only; never copied into active storage |
| Disposable Testnet rollback rehearsal | `.checkpoint/phase104-isolated/invoices-testnet-rollback-check.sqlite` — consistent copy; never restored over authoritative data |
| Active Mainnet release | `.checkpoint/phase104-release/apps/{api,bot,web}/dist` — isolated compiled release, with API/bot dependency junctions to existing installed dependencies |
| Preserved Testnet binaries | Existing `apps/{api,bot,web}/dist` — all 50 runtime fingerprints unchanged |

An initial consistent Mainnet backup was also verified at:

`backups/phase104-mainnet-2026-11-28T09-54-10-048Z/`

At final verification, authoritative Mainnet invoice, submitted-transaction and notification-outbox counts were all **zero**. Testnet invoice/payment/notification/authorization/security records matched the post-drain backup exactly. Testnet, Mainnet and AI SQLite integrity checks all returned **ok**.

Mainnet configuration is supplied by the controlled launcher, not by overwriting the Testnet environments. It enables the existing Mainnet profile, pins the public deployment manifest, configures port 3001/chain 1990/start block 12230713/three confirmations, and uses the dedicated DB. Empty DB creation was permitted only for authorized first startup; subsequent starts require the existing file. The API and bot both use the exact public origin above; bot API traffic remains authenticated loopback HTTP.

The API environment excludes Telegram/AI credentials and all signing material. The bot retains existing server-side Telegram/Gemini credentials and the existing usage ledger; deployment private keys are never loaded into API/bot environments. Cloud profiles/polling were not enabled or modified. This remains a local singleton polling deployment, not a Render deployment.

## Validation results

| Validation | Actual result |
| --- | --- |
| Contracts | **87 tests passed**, build/typecheck passed; isolated Mainnet-chain and Phase 5 payment regressions included |
| API | **165 tests passed**, isolated build/typecheck passed |
| Bot | **109 tests passed**, isolated build/typecheck passed |
| Web | **199 tests passed**, isolated build/typecheck passed |
| **Full automated total** | **560 passing tests** |
| Isolated Mainnet HTTP/state/fee checks | **20 assertions passed**, separate port 3002/disposable DB |
| Isolated restricted gateway checks | **17 assertions passed** |
| Public security/smoke checks | **47 assertions passed** on the replacement URL |
| Additional actual Mainnet private-path checks | **6 passed**: Mainnet SQLite paths, signer environment, private deployment journal, operational result and private configuration backup |
| Public health/readiness/network/config | All **HTTP 200**, correct Mainnet identity, contract, origin and three confirmations |
| Deterministic bot checks | `/help`, `/network`, `/balance`, `/ai_usage` handler replies validated against actual API/ledger; **mocked classifier called zero times** |
| Telegram transport readiness | `getMe` identifies `QIEAgentPayBot`; webhook empty; one local polling process and polling startup observed; no polling conflict observed |
| Rollback rehearsal | Testnet API on disposable copy/port 3003 passed health/readiness/config and historical paid creation/payment receipt verification; rehearsal then stopped |
| Candidate runtime secret comparison | **53 files scanned, zero configured-secret matches** |
| Preservation | All 50 original runtime files, eight configurations, Testnet records and all three AI-ledger tables unchanged |

The deterministic bot checks dispatch synthetic updates with replies captured locally; they are **not** a claim of newly observed actual Telegram user delivery. Actual Mainnet Telegram/wallet acceptance is the manual procedure below. No real wallet extension was automated or a signature popup approved.

### RPC, contract and security evidence

Both official endpoints freshly verified chain 1990, pinned Mainnet genesis, successful deployment receipt, canonical deployment block and exact runtime hash:

`0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`

Both returned merchant/customer balances **0.001 / 0.002 QIE**, current gas price **1.125 gwei** and priority fee **0.125 gwei**. Observed heads were **12231141 / 12231143**. Existing health-aware endpoint selection, circuit breakers, session pinning, canonical checks, concurrency caps, RPC-call budgets, no-amplification retry limits and operation deadlines remain enabled. Fault/disagreement paths were covered by regression tests; no deliberate outage was injected into the live Mainnet service.

The isolated unsigned create estimate used an actual Mainnet merchant address and synthetic invoice details against the deployed contract:

- Gas estimate / complete-envelope estimate: **148320 / 148320**.
- 20%-buffered gas limit: **177984**.
- EIP-1559 fee cap: **2.125 gwei**.
- Maximum fee: **0.000378216 QIE**; merchant funds sufficient.
- Measured backend quote duration: **7469 ms**.

This is a read-only `eth_estimateGas` simulation, not invoice creation. A real customer `payInvoice` fee preview must wait until a confirmed unpaid Mainnet invoice exists; the API correctly rejected payment of the disposable prepared-only invoice. Mainnet activation does not bypass that requirement.

Wrong-merchant creation, premature payment, cross-origin preparation, unrelated funding-transaction hints and attempted local compatibility were rejected. The API did not treat an existing Testnet invoice ID as a Mainnet invoice. Mainnet fee logic never enables the Testnet zero-tip exception or experimental Hardhat estimation paths.

Gateway checks cover internal-route denial, unknown/filesystem path denial, private environment/database/ledger/log/backup/recovery isolation, stripping untrusted authorization/forwarding headers, narrow proxy trust, HTTPS/HSTS/CSP/`nosniff`, origin checks and rate-limit resistance to spoofed forwarded IPs. Only `127.0.0.1:8787` is tunneled. API 3001, retained Testnet API 3000 and Hardhat 8545 are not directly exposed. The live Mainnet static page/bundle/config were served successfully.

## Service handover and operator state

| Service | PID | Launcher | Local role |
| --- | ---: | ---: | --- |
| Mainnet API | **16820** | **12584** | `127.0.0.1:3001`, isolated Mainnet release/DB |
| Mainnet bot | **16492** | **18316** | One Telegram polling instance; private API URL `http://127.0.0.1:3001` |
| Caddy | **18532** | **12996** | `127.0.0.1:8787`, Mainnet upstream only |
| cloudflared | **12884** | **15680** | One free Quick Tunnel |
| Retained Testnet API | **14296** | **11848** | `127.0.0.1:3000`, private rollback service |

Old Testnet bot PID 9840 was gracefully drained before Mainnet polling started. Isolated APIs on ports 3002 and 3003 were stopped after validation. PIDs are timestamped; controllers verify executable, exact entry and parent/launcher identity before stopping anything. No Hardhat process was started, stopped or reset.

One matching local bot process was independently confirmed by process inventory. The only relevant listeners were **127.0.0.1:3000, 127.0.0.1:3001 and 127.0.0.1:8787**; the rehearsal ports and 8545 were not listening at this check. The last public recheck returned HTTP 200 for health, readiness, network and configuration. Testnet notification polling is paused while the one active bot serves Mainnet; its durable records remain available for rollback, rather than being imported into Mainnet.

Operational state: `.checkpoint/phase104-state.json`. Launch/stop controller: `.checkpoint/phase104-control.ps1`. Active public/readiness/security results, backup metadata and release files are private ignored operational artifacts. Preserve this directory for the running demo; do not delete or publish it.

Logs:

- `.checkpoint/phase104-api-mainnet-{stdout,stderr}.log`
- `.checkpoint/phase104-bot-mainnet-{stdout,stderr}.log`
- `.checkpoint/phase104-gateway-mainnet-{stdout,stderr}.log`
- `.checkpoint/phase104-tunnel-{stdout,stderr}.log`

Two controlled startup issues were corrected without application/security changes: the bot launcher initially validated against the preserved Testnet build, so its chain guard blocked startup before polling; it now validates against the new Mainnet release. A rollback rehearsal probe initially ran before the startup identity checks had finished/listener opened; a bounded listen wait corrected the probe timing. Relative launcher-path identity checks were also corrected while retaining exact entry, executable and parent-PID checks. RPC deadlines, chain checks and spending controls were not relaxed.

## AI preservation

Gemini remains configured server-side for the free-tier `gemini-3.5-flash-lite` integration: timeout **8000 ms**, output budget **512**, retries **0**, per-user **1/minute and 5/day**, global **10/day**. There is no paid-model fallback. All ledger tables match the backup, with **six retained request reservations and zero new requests**.

Natural rolling-window expiry currently exposes **six** available provider requests in the application, but the remaining **operator-authorized AI testing budget stays four**. Do not interpret natural expiry as permission for extra calls. The manual flow below uses deterministic commands only and does not need Gemini.

## Exact manual Mainnet acceptance procedure

These are **operator actions for the next manual test**, not actions performed by this activation. Wallet approval spends real Mainnet QIE. Use synthetic descriptions; never enter private keys or seed phrases in Telegram or the web interface. Keep the dedicated deployer out of the browser flow.

1. Open https://t.me/QIEAgentPayBot in the actual Telegram conversation. Send `/network` and verify **QIE Mainnet / 1990 / QIE**. Send `/help` and verify its real-QIE Mainnet notice. `/ai_usage` is optional and consumes no model call. Do not send natural-language requests during this acceptance.
2. Prepare one unsigned invoice with this deterministic command:

   ```text
   /invoice 0x745DEC0F5766fe154EFDeD735FC628023BF20863 0.0001 60 Mainnet acceptance 001
   ```

   Confirm merchant, **0.0001 QIE**, description, one-hour expiry, Mainnet and an HTTPS signing link on **edinburgh-annie-vector-upcoming.trycloudflare.com**. The reply must say preparation/unsigned; it is not yet on chain. Save the actual invoice ID returned by the bot. Do not reuse an old Testnet link or the disposable readiness ID.
3. Open the returned link using the merchant's MetaMask account **`0x745DEC0F5766fe154EFDeD735FC628023BF20863`**. Select **QIE Mainnet 1990**, using official RPC1 or RPC5. Verify the interface shows Mainnet/real QIE, the exact contract above, matching merchant balance and successful bytecode verification. Experimental local options must be unavailable/disabled.
4. Click the read-only transaction/fee preview. Verify sender=merchant, recipient=the Mainnet contract, invoice amount **0.0001 QIE** in the invoice details, transaction native value **0** for creation, and acceptable network fee within the merchant balance. Stop on any chain/bytecode/simulation/insufficient-funds error. The current sample quote is not a guaranteed future fee.
5. **When ready to perform the manual transaction**, choose merchant invoice creation and explicitly approve `createInvoice` in MetaMask once. Reject unexpected account, recipient, network or value. Save the transaction hash. Do not resend while pending. Wait for at least **three confirmations** and refresh until **unpaid — verified on chain**. `/invoice_status <actualInvoiceId>` must agree.
6. While still connected as the merchant, choose **Optional: authorize Telegram payment alerts** if desired. Review the scoped message for chain **1990**, the exact contract and invoice ID, then explicitly approve the wallet message signature. This is a separate notification-authorization signature, not a payment. Wait for **Telegram payment alerts enabled** before expecting an alert. Do not share its signature or credentials in a public recording.
7. Send `/payment <actualInvoiceId>` to obtain the customer link. Open it in a separate browser profile or switch to customer **`0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F`**. Confirm the selected address, Mainnet 1990, matching balance, verified unpaid/unexpired invoice and exact **0.0001-QIE** payment value. Preview fees freshly. A payment estimate becomes valid only after step 5 confirms creation.
8. **When ready to make the manual payment**, approve `payInvoice` once in the customer wallet. It sends exactly **0.0001 QIE plus gas**, to the contract for atomic merchant settlement. Do not retry an uncertain submission. Record its hash, wait for three confirmations, then refresh status. A submitted toast/hash is not verified payment.
9. Verify **paid — verified on chain**, the actual customer payer, amount, canonical receipt/event and confirmation count. The merchant receives the invoice value directly. With step 6 authorized, check that the real merchant Telegram conversation receives the automatic verified-payment alert. Allow confirmation/RPC and polling time; never manufacture a notification or manually acknowledge delivery to make the demo pass.
10. Attempting a second payment should be disabled/refused. Do not send another transaction to test rejection. Record the UI result, creation/payment hashes, actual fees and notification result. Share only public/sanitized evidence for verification and the video.

No acceptance transaction or real Telegram payment alert has yet been observed on Mainnet. If anything fails, stop before another approval/payment; preserve IDs/hashes and inspect sanitized diagnostics. Do not change keys, reset data, clear journals or enable a compatibility workaround.

## Keep available and rollback without data loss

Keep the machine powered, awake and online. Do not close hidden launchers, restart the old Phase 7 helpers, start a second bot or expose another port. Check periodically, not in a tight loop:

```powershell
Invoke-RestMethod 'https://edinburgh-annie-vector-upcoming.trycloudflare.com/health' -TimeoutSec 15
Invoke-RestMethod 'https://edinburgh-annie-vector-upcoming.trycloudflare.com/ready' -TimeoutSec 25
Invoke-RestMethod 'https://edinburgh-annie-vector-upcoming.trycloudflare.com/api/network' -TimeoutSec 25
```

[Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) have temporary hostnames and no uptime guarantee. If registration again reports a missing tunnel or DNS fails, keep databases and ledgers, inspect logs and use a controlled maintenance/origin handover. A replacement origin requires matching API/bot settings and repeat public checks; simply restarting cloudflared is insufficient. No automatic recurring recovery was installed.

Rollback is prepared in **`.checkpoint/phase104-rollback.ps1`**. It was **not executed against the active environment** because activation passed. Its API/database branch was rehearsed successfully on a disposable Testnet copy, including the existing paid invoice. Telegram rollback/polling/public switch were not rehearsed, to avoid unnecessary active-service changes.

When rollback is needed/authorized, from the project root:

```powershell
powershell.exe -NoProfile -File .checkpoint/phase104-rollback.ps1
```

The procedure moves the gateway to maintenance, gracefully stops the Mainnet bot/API, verifies a fresh Mainnet DB backup, retains that Mainnet DB and the **current shared AI ledger**, restarts the preserved Testnet API with the current valid public origin and its original authoritative database, verifies historical paid receipts, starts exactly one Testnet bot, then switches the gateway only after verification. Public security/readiness are checked again. On failure it keeps maintenance or closes the tunnel. It **never restores a stale database over either live network or resets AI allowance**. If the public tunnel itself has expired, recover it under controlled authorization before promising public rollback availability.

## Remaining gates

- Actual separate-browser Mainnet wallet connection/preview, merchant creation, customer payment and authorized Telegram alert acceptance.
- Reliable uptime through judging; Quick Tunnel replacement may be needed again.
- Recording/video and team/submission assets, plus separately approved repository checkpoint/publication; Mainnet metadata and this activation report remain uncommitted.
- A deployed contract and activated interface do not establish end-to-end acceptance or complete hackathon eligibility by themselves.

No further transaction, AI use, paid service, public entry submission or Git publication is authorized by this report. Await manual acceptance results and further approval.
