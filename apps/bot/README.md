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
- `/confirm <code>`: one-time confirmation of the current AI invoice summary; never wallet approval.
- `/cancel`, `/reset`: discard the AI session and unconfirmed draft; cannot undo an existing preparation or transaction.

Optional natural-language assistance is disabled by default. It classifies eight allowlisted intents, collects invoice fields, requires explicit summary confirmation, and uses the same validated backend. Model output never determines blockchain facts. No keys, signatures, authorization grants or Telegram identities are sent to the model. Screened public user text and bounded draft fields are sent to the operator-configured provider only when AI is enabled; avoid personal information. See [Phase 6D](../../docs/PHASE6D-AI.md) for configuration, quotas, privacy limits and mocked verification.

For a $0 Google Gemini setup, use the documentation-only [Gemini template](gemini.env.example) and [Phase 6D.1 instructions](../../docs/PHASE6D1-GEMINI.md). Manually merge into ignored `.env.local`, never overwrite existing credentials. AI remains disabled pending approval, free-project/quota verification and a coordinated API/bot upgrade; legacy 2.5 access may be unavailable for new projects.

Run `node scripts/setup-local.mjs` once from the repository root to create paired ignored API/bot configuration without printing the shared credential. Keep your existing `TELEGRAM_BOT_TOKEN` in `apps/bot/.env`. Start the blockchain, local contract and API as described in the root README, then run:

```powershell
npm.cmd --prefix .\apps\bot run dev:local
```

The merchant must authorize the requesting Telegram conversation using the optional message-signature button in the wallet page. The backend verifies merchant ownership and canonical payment receipts before issuing a notification claim. The bot polls every five seconds. Phase 6C durable leases and outbox states recover known-unsent work; uncertain sends require conservative reconciliation and are not automatically retried. Exactly-once Telegram delivery cannot be guaranteed. See [Phase 6C recovery procedures](../../docs/PHASE6C-RELIABILITY.md).

Only one long-polling bot instance should use a Telegram token. The manual loopback signing link must be opened on the computer running the API, preferably from Telegram Desktop. The automated tests use mocked Telegram APIs and need no live credentials.

```powershell
npm.cmd --prefix .\apps\bot run check
```

See [the Phase 5 report](../../docs/PHASE5.md) for verified results and limitations.

Gemini-free activation requires the initialized private usage ledger. `/ai_usage` reports local counters without a model request. See [Phase 6D.4 diagnostics and recovery](../../docs/PHASE6D4-AI-DIAGNOSTICS.md) before any controlled restart; current activation awaits approval.
