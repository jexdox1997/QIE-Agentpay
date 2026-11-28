# Phase 10.5 — Verified manual Mainnet acceptance

**Passed November 28, 2026.** The operator completed the MetaMask merchant creation, scoped Telegram authorization and customer payment flow. Independent read-only checks through **official RPC1 and RPC5** verified the creation/payment receipts, canonical blocks, exact-value settlement and final state. Persistent records corroborate one successful Telegram send, and the operator confirmed actual receipt.

No transaction, notification or AI request was sent/replayed by this verification phase. No service was restarted, existing database directly edited/restored, Git commit/tag created or push performed. Normal background monitoring remains active.

## Public evidence

| Item | Verified value |
| --- | --- |
| Network | **QIE Mainnet, 1990** |
| Contract | **`0xD3bE17242Db474B165E493A33f61cD4FFB674D92`** |
| Deployment/start block | **12230713** |
| Invoice ID | **`0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84`** |
| Merchant | `0x745DEC0F5766fe154EFDeD735FC628023BF20863` |
| Customer/payer | `0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F` |
| Invoice/payment value | **100000000000000 wei = 0.0001 QIE** |
| Creation transaction | **`0xbdca6da25b3c5b5a45fc3542e9e659a54f8040c9b39257f61a8bd4ed2ebbb11f`** |
| Payment transaction | **`0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8`** |
| Verified final invoice status | **Paid**, correct merchant, payer, amount and expiry; confirmed-state and latest-state reads agree |

Links: [contract](https://mainnet.qie.digital/address/0xD3bE17242Db474B165E493A33f61cD4FFB674D92), [creation](https://mainnet.qie.digital/tx/0xbdca6da25b3c5b5a45fc3542e9e659a54f8040c9b39257f61a8bd4ed2ebbb11f), [payment](https://mainnet.qie.digital/tx/0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8), [read-only paid invoice](https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/#0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84).

Evidence comes from independent RPC reads; explorer source publication/rendering was not newly verified. Do not pay this already-paid invoice again.

## Receipt and canonical-event verification

Both RPCs verified chain 1990, pinned genesis, canonical original deployment anchor and current exact runtime hash:

`0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`

Both creation and payment transactions have successful receipts and belong to their canonical blocks. Transaction sender, recipient contract, chain ID, exact ABI calldata and native value were checked independently. Receipt events match the invoice ID, merchant, amount, expiry and payer/payment timestamp from the contract's confirmed state.

| Receipt | Creation | Payment |
| --- | --- | --- |
| Block | **12231481** | **12231590** |
| Block hash | `0xf3f8f8335c20460c8240e0b215ed716f281206d7f10ad1e7b62cc3ec6d65ab63` | `0x89aa3d4853747101d6cd3f3d8c3add8288193211dc58cbe7cc10b75e7c294db1` |
| Status | **1** | **1** |
| Confirmations at RPC1 / RPC5 checks | **185 / 190** | **76 / 81** |
| Gas used | **143345** | **92462** |
| Effective gas price | **1.125 gwei** | **1.125 gwei** |
| Actual network fee | **0.000161263125 QIE** | **0.00010401975 QIE** |
| Native transaction value | **0 QIE** | **0.0001 QIE** |

An invoice-topic event scan from deployment through each verification head found exactly **one InvoiceCreated and one InvoicePaid** on each endpoint, with hashes matching the receipts. These were bounded/chunked read-only scans, not submitted-hash assumptions. Current confirmation counts naturally grow after the samples above.

## Exact settlement and historical balances

Both endpoints agreed on balances at the parent and receipt blocks. **Each acceptance block contained only its corresponding transaction**, and canonical parent hashes were checked. This isolates the observed changes to those blocks; verified contract code, successful receipts and matching events corroborate direct merchant settlement without relying on a private debug trace.

| Wallet | Before creation | After creation / before payment | After payment |
| --- | ---: | ---: | ---: |
| Merchant | **0.001 QIE** | **0.000838736875 QIE** | **0.000938736875 QIE** |
| Customer | **0.002 QIE** | **0.002 QIE** | **0.00179598025 QIE** |
| Contract | **0 QIE** | **0 QIE** | **0 QIE** |

Creation reduced merchant balance by exactly **0.000161263125 QIE** in gas. In the payment block, the merchant gained exactly **0.0001 QIE**; the customer spent **0.00020401975 QIE**, comprising the payment plus **0.00010401975 QIE** in gas. The contract retained none of the payment. Combined creation/payment network fees were **0.000265282875 QIE**.

Both endpoints reported merchant/customer latest and pending nonces **1 / 1**, with matching latest/pending balances shown above. There is no evidence of an additional outgoing acceptance transaction from either wallet at the checked state.

## Telegram authorization, delivery and deduplication

Private SQLite records confirm that this invoice has a merchant notification grant and associated Telegram route; neither chat identity, subscription secret nor signature is published.

- One outbox row, linked to the exact payment hash/block/hash above, terminal **sent**, **attempts=1**, **review=0**.
- One delivery-attempt row, outcome **sent**, with a positive recorded Telegram message identifier matching the outbox.
- Legacy deduplication record also **sent** for the same payment.
- Exactly one stored creation hint and one stored payment hint, corresponding to the verified hashes.
- A subsequent read found the notification still **sent once**; no replay, manual acknowledgement or notification send was performed.

The operator confirms actual Telegram arrival and reported **four confirmations at delivery**. The durable send outcome/message identifier corroborate successful Telegram Bot API delivery. This verification did not re-fetch Telegram chat history or independently reconstruct the notification's historical four-confirmation display; the current chain checks have more confirmations. Recorded attempt time is not a read receipt. Telegram exactly-once delivery cannot be guaranteed universally, especially after ambiguous external timeouts; this successful sample shows one recorded attempt/send and no duplicate observed.

Public status returned **paid/confirmed** with both receipt hashes. The payment endpoint returned **payable=false and transaction=null**, preventing a duplicate payment preview. One canonical InvoicePaid plus one stored pay submission and one customer outgoing nonce establish no duplicate successful payment in the observed scope. No second transaction was submitted merely to test rejection.

## Integrity, AI accounting and hosting

Mainnet, Testnet and AI SQLite integrity checks all returned **ok**. The Mainnet database contains **one invoice and two submitted transaction records**, with correct chain/contract identity and no Testnet record mixing. Testnet invoice/payment/notification/authorization/security records exactly match the preserved post-drain backup. All three AI ledger tables, eight preserved configurations and 50 original Testnet runtime files remain unchanged.

The AI ledger retains the same **six historical reservations**. Current rolling availability is **six** because of natural expiry; the remaining operator-authorized AI testing budget remains **four**. No model call, admission reset or provider retry occurred. This particular Mainnet invoice used the deterministic workflow, not a new Gemini request. Earlier live AI acceptance is documented separately in [Phase 6D.6](PHASE6D6-FINAL-AI-ACCEPTANCE.md).

A consistent, verified acceptance backup was created at **`backups/phase105-acceptance-2026-11-28T10-20-58-926Z/invoices-mainnet.sqlite`** without changing the live database. The backup helper initially referenced the preserved Testnet-only storage validator, which rejects populated chain-1990 rows; it was corrected to use the active, already-validated Mainnet storage implementation. No schema rule was weakened. The private rollback Mainnet-backup helper was corrected likewise; application source and services were not changed/restarted.

Current Mainnet public origin: **https://edinburgh-annie-vector-upcoming.trycloudflare.com**. Fresh checks returned:

- HTTP **200**: health, readiness, verified Mainnet network/configuration, this invoice's status/payment endpoints.
- HTTP **404**: private notification route, actual Mainnet SQLite path, dedicated signer environment and private verification artifact.
- Exactly **one** matching local Telegram polling process remained active; no service restart occurred.

Keep the machine powered, awake and online. The free Quick Tunnel is temporary, has no uptime guarantee and previous allocations expired while processes remained alive. Recheck before judging. No paid hosting or automatic recurring tunnel recovery was introduced.

## Release/submission status

**MetaMask Mainnet end-to-end payment acceptance is complete.** This resolves the prior technical deployment/payment-demonstration gap. Organizer eligibility still depends on the full submission, originality, team declarations and other rules; it is not guaranteed by a successful payment.

The activation baseline passed **560 tests** with all builds/typechecks. This phase changes documentation/public evidence only; no fresh full-suite run is claimed. New evidence is the independently verified real Mainnet flow and read-only preservation/public-status checks.

See the updated [submission checklist](PHASE9-SUBMISSION.md), [submission copy](PHASE9-SUBMISSION-COPY.md), [4:30 video script](PHASE9-DEMO-SCRIPT.md) and [v1.0.0 checkpoint proposal](PHASE105-CHECKPOINT.md). Video recording/upload, team presentation, licensing/attribution review, stable judging access, checkpoint publication and final entry approval remain outstanding. Native QIE Wallet Mainnet E2E acceptance is not claimed; this sample used MetaMask.

No commit, annotated tag, push, new transaction, model request, notification replay or submission is authorized by this report. Await further approval.
