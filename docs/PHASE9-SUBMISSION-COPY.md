# QIE AgentPay — Mainnet submission copy for review

Updated November 28, 2026 after verified manual Mainnet acceptance. Draft only, not submitted. Final entry requires owner review of links, team, licensing and assets; do not promise production availability or organizer approval.

## Name, tagline and track

**QIE AgentPay** — Telegram invoices and AI-assisted payment guidance, with wallet-controlled signing and verified QIE settlement.

Recommended primary track: **Commerce & Real World**. AI + Autonomous Agents is an alternative emphasis; the assistant cannot autonomously sign or move funds.

## Short description

QIE AgentPay turns Telegram invoice requests into wallet-controlled QIE payments. Merchants review an unsigned preparation and approve creation in their own wallet; customers separately approve an exact-value payment that settles directly to the merchant. Canonical receipts and contract events drive verified status and authorized Telegram alerts. An optional Gemini assistant produces validated drafts and payment guidance without signing authority. MetaMask Mainnet end-to-end acceptance and a real Telegram payment notification are verified.

## Problem

Messaging-based merchants need an exact amount, invoice reference, expiry, safe signing flow and evidence that payment settled. Sharing a wallet address and checking customer-supplied hashes manually is error-prone. A submitted hash is not payment confirmation.

## Product and workflow

The merchant uses a deterministic command or the optional AI assistant to describe an invoice. AI drafts require complete details and explicit confirmation. The API validates the address, decimal amount and expiry, generates a collision-resistant bytes32 identifier and prepares unsigned calldata. Preparation does not create an on-chain invoice.

The browser interface verifies the active network, contract bytecode, sender, invoice state, simulations, balance and fees. The merchant approves createInvoice in their own wallet. A customer independently approves payInvoice with the exact native-QIE amount. The immutable Solidity contract settles atomically to the merchant. The API verifies canonical receipts and matching events before marking payment confirmed. Scoped merchant authorization enables an automatic Telegram alert through the durable notification outbox.

Neither backend nor AI holds user signing authority. Model output is strictly validated and mapped to an operation allowlist; blockchain facts come from verified API reads. The payment contract has no custody account, withdrawal function, owner or upgrade mechanism.

## Main features

- Telegram commands plus optional natural-language invoice drafts, status, wallet balance, payment guidance and network information.
- Explicit review/confirmation/cancellation, bounded isolated conversations and persistent AI usage accounting.
- Separately selected MetaMask/native QIE Wallet providers; completed Mainnet E2E acceptance used MetaMask.
- Exact decimal-to-wei conversion, merchant-authorized creation, expiry and duplicate-payment protection.
- Noncustodial native-QIE settlement and receipt/event-backed status.
- Bounded RPC failover, circuit breakers, canonical evidence checks, concurrency/deadline controls and route-specific abuse limits.
- Persistent network-scoped invoice/notification storage, leased outbox recovery and conservative ambiguous-delivery handling.
- Hardhat, Testnet and Mainnet profiles with separate data; experimental local and Testnet fee exceptions stay disabled on Mainnet.

## Technical architecture

Node.js 24/TypeScript power the Telegraf bot and Express API. ethers connects the browser and read-only verification layer to Solidity QIEInvoicePayments. SQLite stores invoice preparations, scoped authorization, event cursors, transaction hints and durable notification state. Gemini uses an OpenAI-compatible structured-output adapter with strict Zod validation, server-side credentials, timeout/token bounds, persistent quotas and no paid-model fallback.

Telegram user → bot → validated backend operations; browser user → wallet approval → QIE contract; canonical RPC receipt/event reads → verified status → authorized notification outbox → Telegram. AI classifies permitted intent; it cannot select arbitrary URLs/tools or fabricate balances, hashes or payment proofs.

The zero-cost demo runs one local Mainnet API/web service behind a restricted loopback Caddy gateway and free Cloudflare Quick Tunnel, with one Telegram polling process. Private API traffic remains local and authenticated. This temporary, single-host architecture has no guaranteed uptime.

## Verified Mainnet evidence

- Chain **1990**, contract **0xD3bE17242Db474B165E493A33f61cD4FFB674D92**, deployment block **12230713**.
- Invoice **0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84**.
- Merchant creation **0xbdca6da25b3c5b5a45fc3542e9e659a54f8040c9b39257f61a8bd4ed2ebbb11f**.
- Customer payment **0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8**, exactly **0.0001 QIE**.
- Independent RPC1/RPC5 verification: successful canonical receipts, exact contract state/events, merchant +0.0001 QIE in the payment block, no retained contract payment, and customer amount-plus-gas deduction.
- Actual creation/payment fees: **0.000161263125 / 0.00010401975 QIE**.
- One persistent authorized notification, one successful delivery attempt and a recorded Telegram message identifier; actual arrival confirmed by the operator.

The activation baseline passed **560 automated tests** (87 contracts, 165 API, 109 bot, 199 web), plus successful builds/typechecks and public security checks. These tests and the real Mainnet acceptance are separate evidence. Earlier live Gemini/Telegram draft/cancel acceptance used Testnet; this Mainnet payment used deterministic commands and consumed no new model requests.

## Judge links

- Repository: https://github.com/jexdox1997/QIE-Agentpay
- Published source baseline: https://github.com/jexdox1997/QIE-Agentpay/tree/v0.8.0-mainnet-ready
- Mainnet release milestone: https://github.com/jexdox1997/QIE-Agentpay/tree/v1.0.0-mainnet — verified deployment/acceptance evidence; check the public reference before entry submission.
- Bot: https://t.me/QIEAgentPayBot
- Mainnet app: https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/
- Paid invoice: https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/#0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84
- Contract: https://mainnet.qie.digital/address/0xD3bE17242Db474B165E493A33f61cD4FFB674D92
- Payment: https://mainnet.qie.digital/tx/0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8
- Full evidence: [Phase 10.5](PHASE105-MAINNET-ACCEPTANCE.md), with the public deployment manifest and receipt/settlement details included in the Mainnet release milestone.
- Video and team presentation: **owner-supplied approved links pending**.

## Limitations and team presentation

This is a verified Mainnet MVP, not an independently audited production service. Native QIE Wallet Mainnet E2E acceptance remains unverified. Quick Tunnel uptime/hostname persistence, single-host storage, public chain metadata, upstream RPC latency, AI free-tier limits/privacy and ambiguous Telegram outcomes remain operational limits. Exactly-once Telegram delivery is not universally guaranteed. Do not describe one synthetic developer payment as real customer traction or business revenue.

Owner must confirm repository-wide licensing/attribution, team eligibility and original work. Five-slide presentation: (1) messaging merchant problem, (2) reviewed invoice-to-settlement workflow, (3) architecture/security boundaries, (4) real Mainnet proof plus 560-test baseline, (5) real team roles and merchant-pilot plan with achieved and planned traction clearly separated. Do not invent names, users, revenue or partnerships.
