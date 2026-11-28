# Phase 10.3 — Authorized Mainnet acceptance wallet funding

**Completed November 28, 2026, at 10:31:32 WAT (Africa/Lagos).** Exactly two native-QIE funding transfers were submitted sequentially on **QIE Mainnet, chain 1990**. Both successful receipts, canonical blocks and final balances were verified independently through official RPC1 and RPC5. Funding authorization is disabled.

No Mainnet service activation, database creation, invoice creation, customer payment, AI request, service restart, paid hosting purchase, Git commit or push occurred.

## Authorized scope and actual expenditure

Sender: **`0x90Bc381D54eEcB2524e570dD81DbEa51C789a7a4`**.

Authorized transfers only:

| Role | Recipient | Amount |
| --- | --- | ---: |
| Merchant | `0x745DEC0F5766fe154EFDeD735FC628023BF20863` | **0.001 QIE** |
| Customer | `0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F` | **0.002 QIE** |

| Budget item | QIE |
| --- | ---: |
| Authorized combined maximum, including principal and all fees | **0.0035** |
| Refreshed buffered combined maximum before execution | **0.0031071** |
| Actual principal transferred | **0.003** |
| Actual merchant-transfer fee | **0.000023625** |
| Actual customer-transfer fee | **0.000023625** |
| Actual combined network fees | **0.00004725** |
| **Actual total expenditure** | **0.00304725** |
| Unused authorized headroom | **0.00045275** |

The observed sender balance decrease exactly matched the actual combined expenditure. No other outgoing nonce was consumed by this operation.

## Preflight and deployment evidence

Read-only preflight and immediate execution checks used:

- Primary **https://rpc1mainnet.qie.digital/**.
- Independent verifier **https://rpc5mainnet.qie.digital/**.

Both verified chain **1990 / 0x7c6**, pinned genesis `0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa`, latest/pending deployer nonce **1 / 1**, latest/pending balance **0.099186113697178718 QIE**, and zero balances for both recipients. Sender and recipients had empty code and were checked as plain externally owned accounts. The locally configured signer derived the exact approved public sender; no key or signed transaction was logged or placed in command-line arguments.

Both RPCs agreed on common preflight block **12230842**, hash `0xd53f4170dcbceaa04938dbde5f004893561e30e1784753806269c72d69a8b701`. The execution runner repeated its preflight and canonical checks before signing, and rechecked state, fees, nonce and deployment evidence before each transfer.

The already deployed `QIEInvoicePayments` remained independently verified:

- Address: **`0xD3bE17242Db474B165E493A33f61cD4FFB674D92`**.
- Deployment block **12230713**, canonical hash `0xf09a2d62a5df9fa59a9732df0d3c897446aa7b7af971cac7a56289970207ba8c`.
- Successful creation transaction `0xf87e10fa45b515809e1e1e5fadc24fb97cfda8594f260137ce605031017b9cea`.
- Runtime hash `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.

At the refreshed samples, base fee was **1 gwei**, priority fee **0.125 gwei**, current gas price **1.125 gwei**, and EIP-1559 max fee **2.125 gwei**. Each transfer estimated **21000 gas** with a **25200-gas** buffered limit and maximum fee reserve **0.00005355 QIE**. Both full transaction envelopes were independently estimated and simulated before signing, with empty calldata and exact recipient/value. No legacy/Testnet/local compatibility workaround was used.

## Transfer 1 — merchant

- Amount: **0.001 QIE**.
- Sender nonce: **1**.
- Transaction: **`0x5421fc9898f4677151bdcb5ba395f8d36690fc7150d45832bc7207429c2dcd59`**.
- Receipt: **successful**, block **12230879**.
- Canonical block hash: `0x55a39db72843c135963f6bf9e51fe64fbcc32cb769a809d9adf1ea26e2f9e626`.
- Gas used: **21000**; effective gas price: **1125000000 wei**.
- Actual fee: **23625000000000 wei = 0.000023625 QIE**.
- Confirmations at verification: **5 on RPC1, 7 on RPC5**.

[Explorer transaction](https://mainnet.qie.digital/tx/0x5421fc9898f4677151bdcb5ba395f8d36690fc7150d45832bc7207429c2dcd59). Evidence was obtained from RPCs; explorer rendering was not separately tested.

The merchant transfer's successful canonical receipt was verified on both RPCs before any customer transfer was signed or submitted. The next state check required deployer latest/pending nonce **2 / 2**.

## Transfer 2 — customer

- Amount: **0.002 QIE**.
- Sender nonce: **2**.
- Transaction: **`0x0e7b82cff8da6b066a89d274aa1caa4346975f39e9c1ac16257693d6d01d4715`**.
- Receipt: **successful**, block **12230899**.
- Canonical block hash: `0xfc7fd79e351350bf87bc7c09354b8e65b2b5f4a053d85e7724421bf959e715bb`.
- Gas used: **21000**; effective gas price: **1125000000 wei**.
- Actual fee: **23625000000000 wei = 0.000023625 QIE**.
- Confirmations at verification: **7 on RPC1, 8 on RPC5**.

[Explorer transaction](https://mainnet.qie.digital/tx/0x0e7b82cff8da6b066a89d274aa1caa4346975f39e9c1ac16257693d6d01d4715).

## Final balances — independently agreed on RPC1 and RPC5

| Wallet | Final latest balance | Final pending balance |
| --- | ---: | ---: |
| Merchant | **0.001 QIE** | **0.001 QIE** |
| Customer | **0.002 QIE** | **0.002 QIE** |
| Dedicated deployer | **0.096138863697178718 QIE** | **0.096138863697178718 QIE** |

Deployer latest/pending nonce: **3 / 3**. Final observed heads were **12230907 / 12230910**. Each recipient's observed balance increased by exactly the authorized amount. All balance and receipt comparisons used both endpoints; no supplied hash alone was accepted as proof.

## Safety controls, tests and records

The ignored one-shot runner hardcodes the exact two recipient/value/nonce pairs, enforces the **combined** principal-plus-fee ceiling using integer wei, and rechecks fees/balances before each signature. It rejects nonempty calldata, unexpected chain/nonce/recipient/value, changed contract evidence, receipt/block disagreement and insufficient confirmations. It writes a no-overwrite funding journal and each locally computed transaction hash before the corresponding single broadcast call. An uncertain submission stops execution and requires read-only reconciliation; there was **no retry** in this operation.

Six isolated operational guard tests passed: exact plan enforcement, cap including a one-wei excess, canonical confirmation requirements, wrong-chain/nonce/recipient/value/calldata rejection, failed/unrelated receipts, and unexpected envelope/fee evidence. These are one-shot runner tests, not a new full-project regression count. No application or Solidity source changed, and the 560-test checkpoint baseline was not rerun here.

Funding authorization was enabled only in the controlled invocation's process environment. The runner's `finally` and the PowerShell `finally` disabled it and removed the confirmation phrase on completion/failure. The terminal journal records **`fundingAuthorizationEnabled: false`**. Deployment authorization remained disabled in the untouched dedicated signer file. No reusable funding authorization was placed in populated application environments.

Private ignored artifacts:

- `.checkpoint/phase103-funding.json` — exact preflight, two hashes, receipts, balances, actual fees and disabled authorization state.
- `.checkpoint/phase103-preflight.json` — independent preliminary read-only quote.
- `.checkpoint/phase103-funding.mjs` and `phase103-guards.test.mjs` — operational runner/guards, not proposed application source.

Preserve the journal; do not delete it to repeat the operation. No raw/signed transaction or secret was retained in these artifacts. Do not commit operational recovery files or the signer environment.

## Preserved state and remaining approval gates

Both Testnet SQLite integrity checks passed. All 50 compiled Testnet runtime files remained unchanged, and the existing API, bot, gateway and tunnel PIDs remained **14296 / 9840 / 15984 / 18404**. Existing credentials, configuration, backups and invoice data were not altered by the funding runner. The already known temporary public-tunnel outage remains separate; no service or tunnel was restarted.

The AI ledger exactly matches the prior recovery snapshot: **six retained reservations, no new model call and no quota reset**. Current rolling-window availability is **five** due to natural expiry; the remaining authorized Gemini testing budget stays **four**. No AI request was needed for funding verification.

The deployment and wallet funding gates are now complete. Mainnet services/database activation, merchant invoice creation, customer payment, Telegram payment acceptance, public switch/recovery, further AI use, repository publication and hackathon submission still require separate approval. No invoice was created and no customer payment was made in this phase.
