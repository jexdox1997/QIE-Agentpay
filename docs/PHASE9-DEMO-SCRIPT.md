# QIE AgentPay — verified Mainnet 4:30 demo script

Updated November 28, 2026 after [Mainnet acceptance](PHASE105-MAINNET-ACCEPTANCE.md). Target **3–5 minutes**; this is not a verified organizer duration rule. Current script uses the completed **0.0001-QIE Mainnet payment**, not the old Testnet invoice. No new transaction, Gemini request, notification replay, recording or upload is authorized by writing this script.

Use genuine existing footage if available. Its existence has not been verified. If approval-popup footage was not recorded, show a clearly labeled retrospective receipt/chat/UI walkthrough; do not stage a new wallet transaction or fake an unpaid state. Keep Mainnet chain **1990** visible. The earlier AI clip must carry a separate **historical Testnet AI acceptance** label.

| Time | Visual / evidence | Narration |
| --- | --- | --- |
| 0:00–0:25 | Title and Mainnet badge; merchant/customer workflow. | “Merchants already sell through Telegram. Collecting a wallet payment still means sharing amounts, checking explorers and chasing confirmation. QIE AgentPay connects an invoice conversation to verified QIE settlement while users keep control of their wallets. This is our verified Mainnet MVP.” |
| 0:25–0:55 | Genuine earlier Telegram AI draft/cancel transcript, explicitly labeled historical Testnet. If no footage, use a disclosed read-only transcript review. | “Our optional Gemini assistant converts natural language into a validated invoice draft, asks for missing details and requires explicit confirmation. Earlier live Telegram AI acceptance verified that flow and cancellation. For the Mainnet payment shown next, we used deterministic commands and consumed no additional AI request.” |
| 0:55–1:25 | Actual Mainnet invoice-preparation message for 0.0001 QIE and returned signing link. Redact unrelated chats. | “The merchant prepared this 0.0001-QIE invoice in Telegram. The backend validated its address, amount and expiry and returned unsigned calldata with a wallet link. Prepared is separate from on-chain creation. The merchant still had to review and approve the contract transaction.” |
| 1:25–2:05 | Genuine creation footage if available; otherwise retrospective successful creation receipt. Show contract, sender, chain and hash prefix bdca6da2. | “MetaMask was connected as the merchant on QIE Mainnet, chain 1990. The interface verified contract bytecode, invoice details, balance, simulation and fees. The merchant approved creation. Independent RPC checks now confirm the successful transaction in block 12231481 and its matching InvoiceCreated event. The creation fee was 0.000161263125 QIE.” |
| 2:05–2:45 | Genuine customer-payment footage if available, then receipt c90adcf8; label any time skips. Never click Pay again on this paid invoice. | “The customer used a separate wallet and approved exactly 0.0001 QIE plus gas. The contract requires the exact amount, rejects expired or duplicate payment and settles directly to the merchant. This payment succeeded in block 12231590. Its network fee was 0.00010401975 QIE.” |
| 2:45–3:20 | Current read-only paid invoice, canonical receipt/events and historical balance delta summary. | “A transaction hash alone is not confirmation. The API verified successful receipts, canonical blocks and contract events. Both official RPCs agree the invoice is paid. The merchant gained exactly 0.0001 QIE in the payment block; the customer spent that amount plus gas. The contract retained none of the payment.” |
| 3:20–3:50 | Actual Telegram payment alert and authorized UI state; redact personal metadata. User reported four confirmations at receipt. | “The merchant authorized payment alerts with a scoped wallet signature. After verified payment, Telegram delivered the alert. The durable database shows one successful delivery attempt and one recorded message identifier, matching the operator's receipt. No duplicate notification was observed. Ambiguous external timeouts still require conservative recovery.” |
| 3:50–4:15 | Architecture graphic and 560-test/build summary; brief security boundary card. | “The stack is TypeScript, Express, Telegraf, ethers, SQLite and Solidity. AI output passes strict validation and an operation allowlist. Blockchain facts come from verified reads, and every money-moving action requires a user's wallet approval. The activation passed 560 tests, builds and typechecks.” |
| 4:15–4:30 | Repository, bot, Mainnet app/contract and limitation card. | “QIE AgentPay brings Telegram invoices to verified Mainnet payment without taking custody. MetaMask acceptance is complete. Native QIE Wallet acceptance and production hosting remain further work. This public demo uses temporary free hosting; recheck the link before judging.” |

## Public proof card

- Mainnet contract: 0xD3bE17242Db474B165E493A33f61cD4FFB674D92.
- Invoice: 0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84.
- Creation: 0xbdca6da25b3c5b5a45fc3542e9e659a54f8040c9b39257f61a8bd4ed2ebbb11f.
- Payment: 0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8.
- App: https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/.
- Bot: https://t.me/QIEAgentPayBot.
- Repo: https://github.com/jexdox1997/QIE-Agentpay.

## Recording/review gates

Keep the earlier AI/Testnet clip separate from the real Mainnet payment; do not imply AI was called for this invoice. Functionality is verified but footage/video upload is still unconfirmed. Use genuine prior wallet approval recordings only; if absent, narrate them retrospectively with actual receipts. Never fabricate a popup, unpaid state, payment, notification or continuous live sequence.

Hide seeds, private keys, bot/API credentials, signatures, private chat identities and unrelated activity. Do not open populated environments/databases/logs for the camera. Use captions and readable amounts; label shortened confirmation waits. Watch final playback to check actual length, then test the uploaded video's access from a logged-out browser. A separate team presentation is still required. Publication, new filming transactions/model calls and entry submission require their respective approvals.
