# QIE AgentPay - verified Testnet MVP

Latest verified runtime and AI acceptance: [Phase 6D.6 final acceptance](docs/PHASE6D6-FINAL-AI-ACCEPTANCE.md). Preserve the authoritative database and recovery backups recorded in [Phase 6D.3](docs/PHASE6D3-RPC-RECOVERY.md) when restarting or upgrading.

The public demo remains on Testnet. [Phase 8 Mainnet readiness](docs/PHASE8-MAINNET-READINESS.md) adds isolated chain-1990 profiles, deployment guards and regression coverage; no Mainnet contract has been deployed or real funds spent. Mainnet deployment, funding, real-wallet/payment acceptance and live switching require separate approval. [Phase 7](docs/PHASE7-ZERO-COST-DEMO.md) records the zero-cost demo and operator-reported browser acceptance.

QIE AgentPay prepares invoices in Telegram, asks merchants to create them using their own wallet, and lets customers pay the verified `QIEInvoicePayments` contract. The Express API never signs or broadcasts. The signing interface is a separate browser bundle served by the API at `/wallet/`.

The Testnet MVP has completed manual end-to-end testing with **MetaMask on QIE Testnet, chain 1983**: merchant invoice creation, exact-value customer payment, direct merchant settlement, scoped Telegram alert authorization and automatic verified-payment notification. Invoice preparation remains unsigned; a submitted transaction is never treated as a confirmed payment.

The verified contract is **`0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`**, deployed at block **9943672**. The [public deployment record](apps/contracts/deployments/testnet.json) contains public receipt/code verification metadata only. Testnet profiles use official RPC 4 (`https://rpc4testnet.qie.digital/`) with RPC 5 (`https://rpc5testnet.qie.digital/`) as a startup availability backup. Local Hardhat chain **31337** remains supported separately.

**This is a Testnet MVP, not a production or Mainnet release.** The [Phase 6 production readiness audit](PHASE6-PRODUCTION-READINESS.md) records the original launch blockers. Phases [6A](docs/PHASE6A-SECURITY.md), [6B](docs/PHASE6B-CLOUD.md) and [6C](docs/PHASE6C-RELIABILITY.md) add security controls, cloud profiles/storage procedures and verified RPC/outbox recovery. [Phase 6D](docs/PHASE6D-AI.md) adds an optional AI Telegram intent classifier and conversational invoice drafts with explicit confirmation. Gemini-free live network/invoice acceptance and actual Telegram draft cancellation passed locally; [Phase 6D.6](docs/PHASE6D6-FINAL-AI-ACCEPTANCE.md) records the evidence and limits. AI remains disabled by default in templates; existing deterministic commands work without it. No public-cloud acceptance is claimed. Native QIE Wallet is preferred in the UI, while completed wallet Testnet E2E acceptance is specifically MetaMask; native-wallet Testnet E2E acceptance remains pending.

See [Testnet setup and restart instructions](docs/TESTNET-END-TO-END.md), [the deployment report](docs/TESTNET-DEPLOYMENT.md), and [the Phase 5 local implementation report](docs/PHASE5.md). Historical documents describe results at their recorded stage and may predate the successful manual Testnet flow. Existing deployments and databases must be preserved; the local deployment/funding instructions below are for a fresh disposable local demo, not steps to repeat against the running environment.

## Prerequisites and installation

Use Node.js **24.x**, PowerShell and a browser wallet supporting EIP-1193. You will need two disposable local development accounts created inside your wallet, and an existing Telegram bot token for the optional real Telegram demonstration. Never paste wallet private keys or seed phrases into this project, Telegram, terminal commands or the signing page.

From the repository root:

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\api ci
npm.cmd --prefix .\apps\bot ci
npm.cmd --prefix .\apps\web ci
npm.cmd --prefix .\apps\contracts ci
npm.cmd --prefix .\apps\contracts run build
npm.cmd --prefix .\apps\web run build
node .\scripts\setup-local.mjs
```

Run `setup-local.mjs` once. It creates ignored `apps/api/.env.local` and `apps/bot/.env.local` files with a shared random `BOT_API_TOKEN` without printing it. It refuses to overwrite either file. Retain the same shared token across backend and bot restarts. It does not change contract deployment authorization.

Keep your Telegram token in `apps/bot/.env` using the existing `TELEGRAM_BOT_TOKEN` setting. If that file does not exist, copy the template without overwriting existing credentials, then edit it locally:

```powershell
if (-not (Test-Path .\apps\bot\.env)) {
    Copy-Item .\apps\bot\.env.example .\apps\bot\.env
}
```

The bot's `dev:local` command forces its API URL to `http://127.0.0.1:3000`; the API's `dev:local` command forces chain 31337 and RPC `http://127.0.0.1:8545`. These commands do not use Testnet, regardless of an older `.env` RPC value. Use `npm.cmd` in PowerShell to avoid the npm.ps1 execution-policy restriction.

## Start the complete demo

Keep each long-running command in its own PowerShell terminal. Start from the repository root in every terminal.

**Terminal 1 — local blockchain:**

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\contracts run node:local
```

The wrapper binds the node to `127.0.0.1:8545` and suppresses Hardhat's development private-key banner. Do not use an exposed remote Hardhat node.

**Terminal 2 — deploy to that local node, then start the API:**

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\contracts run deploy:dev
npm.cmd --prefix .\apps\api run dev:local
```

`deploy:dev` uses a fixed loopback RPC and refuses any chain other than 31337. It writes only public deployment metadata to ignored `apps/contracts/deployments/local.json`. The API reads that address and deployment block; no environment-file address copying is required. The Solidity payment logic is unchanged.

**Terminal 3 — Telegram bot:**

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\bot run dev:local
```

The bot uses long polling. A real Telegram bot token and Telegram connectivity are required for this manual step; automated tests mock Telegram and require no token.

**Signing interface — served by the API, no fourth server:**

```powershell
Start-Process 'http://127.0.0.1:3000/wallet/'
```

Open the actual invoice link once an invoice is prepared. Use a wallet-enabled desktop browser. A localhost link sent to a phone cannot reach the backend on your computer; open it on the same computer as the API. Rebuild `apps/web` after interface changes.

## One manual invoice-to-payment demonstration

1. Inside your browser wallet create two disposable local accounts, **Merchant Local** and **Customer Local**. Keep all wallet secrets inside the wallet. Configure a local network with RPC `http://127.0.0.1:8545`, chain ID `31337`, and native currency symbol `QIE`. Some wallets label existing Hardhat funds ETH; these are the same local native units.
2. Copy the two public addresses and fund them locally. Replace the placeholders below with public addresses only:

   ```powershell
   npm.cmd --prefix .\apps\contracts run fund:local -- <MERCHANT_PUBLIC_ADDRESS>
   npm.cmd --prefix .\apps\contracts run fund:local -- <CUSTOMER_PUBLIC_ADDRESS>
   ```

   Each command sets that account's local balance to 100 native demo units after verifying chain 31337. This is Hardhat-only balance assignment, not a faucet or public-network transaction.
3. In a private Telegram conversation with your bot, send:

   ```text
   /invoice <MERCHANT_PUBLIC_ADDRESS> 0.25 60 Design work
   ```

   The arguments are merchant, exact decimal QIE amount, expiry in minutes, and description. The reply must say **prepared — NOT created on chain** and provide an invoice ID and `/wallet/#<invoiceId>` link.
4. Open that link on your computer. Select **Merchant Local** and click **Connect QIE Wallet** or **Connect MetaMask**. Check chain 31337, merchant, amount, expiry and contract address. To receive a Telegram alert, click **Optional: authorize Telegram payment alerts** and approve the clearly scoped message signature. It authorizes only the conversation that requested this invoice and transfers no funds; use a private bot conversation for this demo.
5. Click **Merchant: create invoice**, then explicitly approve the contract transaction in your wallet. The backend must verify the `InvoiceCreated` event in a successful canonical receipt before showing **unpaid** and a confirmed creation hash. The customer payment button stays disabled while the invoice is only prepared.
6. Send `/invoice_status <invoiceId>` and `/payment <invoiceId>` to the bot. The former should show verified unpaid status; the latter supplies payment instructions for **exactly 0.25 QIE**. Share the invoice link with the customer.
7. Select **Customer Local** in the wallet (or open the invoice in a second wallet-enabled browser profile). Click **Connect wallet** again so the displayed account matches the selected customer. Click **Customer: pay invoice** and approve `payInvoice(invoiceId)` with exactly 0.25 native QIE plus network gas. Do not send a plain transfer to the merchant or contract.
8. A submitted hash is displayed as unconfirmed. After the backend verifies the successful receipt, contract address, canonical block, confirmations, event fields and paid contract state, the page and `/invoice_status` should show **paid**, the payer, and the verified transaction hash. The payment button is disabled, and `/payment` says not to pay again.
9. If the merchant authorized alerts, the bot polls verified events approximately every five seconds and sends one payment alert to the requesting private conversation. Refresh repeatedly and restart the API and bot while leaving Hardhat running: no second alert should be sent. An ambiguous Telegram send is durably claimed and is intentionally not retried automatically.

Wrong merchant, wrong wallet chain, incorrect amount, duplicate payment and expired invoice are rejected. Expiry is in Unix seconds in the API and minutes in the bot. Browser buttons check fresh on-chain state before signing; the contract is the final duplicate-payment guard.

## API contract

| Route | Behavior |
| --- | --- |
| `POST /api/invoices/prepare` | Strict JSON `{merchant, amount, description, expiresAt}`; `amount` is a decimal string with at most 18 fractional digits; returns a secure bytes32 ID and unsigned `createInvoice` calldata |
| `GET /api/invoices/:invoiceId` | Local preparation or receipt-verified contract details; unknown invoices return 404 |
| `GET /api/invoices/:invoiceId/status` | Same verified state plus submitted transaction attempts |
| `GET /api/invoices/:invoiceId/payment` | Exact-value unsigned `payInvoice` data only for a confirmed unpaid invoice |
| `GET /api/invoice-config` | Public chain ID, contract address, compiled ABI, runtime code hash and confirmation threshold |
| `POST /api/invoices/:invoiceId/transactions` | Records `{hash,kind: create|pay}` as unverified; never broadcasts or treats a supplied hash as proof |
| `POST /api/invoices/:invoiceId/authorize-notifications` | Validates a scoped merchant message signature; never accepts wallet secrets |
| `POST /internal/notifications/claim` | Shared-token authenticated; verifies payments before claiming notifications |
| `POST /internal/notifications/:invoiceId/ack` | Shared-token authenticated delivery acknowledgement |
| `GET /health`, `/api/network`, `/api/wallet/:address/balance` | Existing liveness and verified read endpoints |

Invoice preparation accepts descriptions of 1–240 characters and a future expiry within one year. Unknown fields, including private-key fields, are rejected. Integer wei arithmetic preserves precision. Preparation is not wallet-ownership proof; the contract requires the actual merchant as `msg.sender`, and notification consent additionally requires the merchant signature. Descriptions are off-chain metadata.

## Persistence, tracking and limitations

The API stores preparations, submitted hashes and notification claims in SQLite at `apps/api/data/invoices.sqlite` by default when run using the npm scripts. Keep the database for restarts of the same chain. On a full Hardhat reset, stop the API, archive its old database, and start with a new database/deployment rather than mixing unrelated local chain histories.

Events are polled using `eth_getLogs` in 1,000-block pages from the configured deployment block. State is read at the configured confirmation height; successful canonical receipts must contain the matching contract log. Pending, confirming, failed, unrelated and unverified submissions remain distinct from verified creation/payment. Restarting does not turn submitted hashes into confirmed payments.

This is a locally hosted Testnet MVP. Phase 6A adds route limits, quotas and bounded RPC work; Phase 6C adds verified runtime failover, durable event cursors and a leased notification outbox. Ambiguous Telegram deliveries still require conservative reconciliation; exactly-once delivery cannot be guaranteed. Public invoice metadata, bounded storage and single-host persistence remain operational limits. No live Telegram transport or browser-extension wallet approval is required by automated tests; manual Telegram and MetaMask acceptance are separate evidence.

## Configuration

Native QIE Wallet is the primary wallet option, with MetaMask available separately. See [QIE Wallet support and its manual verification checklist](docs/QIE-WALLET.md). The user has verified Hardhat 31337 on their installed extension; the app still checks the actual selected chain. For wallet gas-estimation failures, see [the QIE compatibility probe and opt-in validated backend fallback](docs/QIE-ESTIMATION.md).

For connection errors or a wallet-popup/native-balance mismatch, see [the read-only wallet diagnostic guide](docs/WALLET-CONNECTION.md). The bare `/wallet/` page supports wallet connection; an existing full invoice link is required to enable invoice actions.

For unavailable network fees or insufficient-funds errors in transaction approval, see [the read-only transaction fee diagnostic guide](docs/TRANSACTION-FEES.md). The invoice page can preview the exact unsigned request and compare wallet/API gas and fee estimates without submitting. Restart only the API after adding the new estimate endpoint; keep the existing Hardhat node and contract.

| API variable | Default / purpose |
| --- | --- |
| `HOST`, `PORT` | `127.0.0.1`, `3000` |
| `CHAIN_ID` | `31337`; only `31337` and `1983` accepted |
| `QIE_RPC_URL` | Loopback for 31337; `https://rpc4testnet.qie.digital/` for 1983 |
| `CONTRACT_ADDRESS`, `CONTRACT_START_BLOCK` | Public deployed instance and first block; loaded from local metadata by `dev:local` |
| `INVOICE_CONFIRMATIONS` | `1` for local demo; choose an appropriate threshold before any future public use |
| `INVOICE_DB_PATH` | `./data/invoices.sqlite`, relative to API working directory |
| `WEB_ORIGIN` | `http://127.0.0.1:3000`; same-origin signing page and POST origin checks |
| `BOT_API_TOKEN` | Shared random API/bot credential stored only in ignored local environment files |
| `RPC_TIMEOUT_MS` | `5000` per invoice RPC request; network/balance operations also have a total deadline |

Bot variables: `TELEGRAM_BOT_TOKEN`, `API_BASE_URL`, `API_TIMEOUT_MS`, and the shared `BOT_API_TOKEN`. The local and Testnet launchers pin the API to localhost. Testnet configuration and read-only diagnostics are documented in [apps/contracts/README.md](apps/contracts/README.md). The existing Testnet deployment is complete: do not redeploy to reproduce this checkpoint. Keep `CONFIRM_QIE_TESTNET_DEPLOYMENT=false`; application runtimes never need a deployment private key.

## Run verification

Install dependencies for all four apps first: the contracts integration test imports the actual API, bot notifier and browser transaction-builder modules.

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\contracts run check
npm.cmd --prefix .\apps\api run check
npm.cmd --prefix .\apps\bot run check
npm.cmd --prefix .\apps\web run check
npm.cmd --prefix .\apps\contracts run test:phase5
```

Each `check` runs build, typecheck and tests (order varies by app). `test:phase5` is an isolated ephemeral Hardhat integration; no external node, bot token, private key, Testnet RPC or browser extension is required. It verifies merchant authorization, the browser transaction builder, precise payment, event/receipt proofs, incorrect/duplicate/expired payment rejection, notification authorization and restart-safe deduplication with mocked Telegram transport.

The latest full automated verification passed builds/typechecks and **534 tests**: contracts 77, API 156, bot 105 and web 196, including isolated invoice/payment integration. Live acceptance is documented separately and does not increase that automated count. API, bot and web dependency audits reported zero known advisories; contract development tooling retains five high package findings from one Zod advisory. No public transactions are needed for automated verification.

For a reproducible build, install from all four committed lockfiles using `npm ci`, compile the contract/exported interface before the API and web, and run the checks above. Local secrets and invoice databases are intentionally absent from the repository. Configuration templates contain placeholders only; never commit populated environment files, private keys, seed phrases, bot credentials, database snapshots or logs.

Read-only QIE provider investigation and current findings: [diagnostic panel guide](docs/QIE-PROVIDER-DIAGNOSTICS.md).

Experimental QIE Wallet estimation-only compatibility for verified local Hardhat, opt-in requirements and read-only verification: [local compatibility guide](docs/QIE-LOCAL-COMPATIBILITY.md).

QIE Testnet deployment is confirmed and verified through RPC 4/5: [deployment result and prepared application configuration](docs/TESTNET-DEPLOYMENT.md). Deployment authorization is restored to false. The API and bot are now configured for Testnet: [active setup, balances and restart commands](docs/TESTNET-END-TO-END.md).

Development wallets are funded on QIE Testnet (merchant 0.01 QIE; customer 0.05 QIE): [verified transfer hashes, fees and balances](docs/TESTNET-FUNDING.md). Further invoice/payment transactions require separate approval.

Testnet invoice retrieval and Telegram consent: [findings, fixes and exact retest](docs/TESTNET-INVOICE-ALERTS.md).

AI failure diagnostics, durable Gemini accounting and controlled local activation are complete. See [Phase 6D.4 architecture](docs/PHASE6D4-AI-DIAGNOSTICS.md), [final acceptance](docs/PHASE6D6-FINAL-AI-ACCEPTANCE.md), [checkpoint proposal](docs/PHASE6CD-CHECKPOINT.md) and [zero-cost public demo plan](docs/ZERO-COST-HACKATHON-DEPLOYMENT.md). Git publication and public exposure require separate approval.
