# QIE AgentPay Telegram bot — Phase 5

The Telegraf bot prepares unsigned invoices, reads verified invoice status and explains exact-value customer payments. It never receives wallet keys, signs transactions or moves funds. The browser signing interface is served by the API.

Use the [root setup and two-wallet demonstration](../../README.md) for exact PowerShell instructions. Phase 5 supersedes the earlier bot-only Phase 2 documentation.

Commands:

- `/start`, `/help`: introduction and usage.
- `/network`: configured Hardhat Local (31337) or QIE Testnet (1983).
- `/balance <publicAddress>`: verified native-token balance.
- `/invoice <merchantAddress> <amountQIE> <expiryMinutes> <description>`: private-chat-only preparation. The reply explicitly says it is not yet created on chain and links to merchant signing.
- `/invoice_status <invoiceId>`: preparation, verified creation/payment status and submitted transaction attempts.
- `/payment <invoiceId>`: customer instructions only for a verified unpaid invoice; paid, expired and prepared invoices cannot be paid.

Run `node scripts/setup-local.mjs` once from the repository root to create paired ignored API/bot configuration without printing the shared credential. Keep your existing `TELEGRAM_BOT_TOKEN` in `apps/bot/.env`. Start the blockchain, local contract and API as described in the root README, then run:

```powershell
npm.cmd --prefix .\apps\bot run dev:local
```

The merchant must authorize the requesting Telegram conversation using the optional message-signature button in the wallet page. The backend verifies merchant ownership and canonical payment receipts before issuing a notification claim. The bot polls every five seconds. Claims persist across restarts and uncertain sends are not retried automatically; at-most-once delivery can miss a notification after a crash or ambiguous failure.

Only one long-polling bot instance should use a Telegram token. The manual loopback signing link must be opened on the computer running the API, preferably from Telegram Desktop. The automated tests use mocked Telegram APIs and need no live credentials.

```powershell
npm.cmd --prefix .\apps\bot run check
```

See [the Phase 5 report](../../docs/PHASE5.md) for verified results and limitations.
