# Phase 10.2 — Authorized Mainnet contract deployment

**Completed November 28, 2026, approximately 10:20 WAT (Africa/Lagos).** Exactly one contract-creation transaction was submitted using the existing reviewed deployment script. No merchant/customer funding, invoice creation/payment, Mainnet application activation, Gemini request, service restart, paid hosting, Git commit or push occurred.

## Verified deployment

| Field | Result |
| --- | --- |
| Network | **QIE Mainnet, chain 1990** |
| Contract | **QIEInvoicePayments** |
| Deployer | `0x90Bc381D54eEcB2524e570dD81DbEa51C789a7a4` |
| Creation nonce | **0** |
| Contract address | **`0xD3bE17242Db474B165E493A33f61cD4FFB674D92`**, exactly as approved |
| Transaction hash | **`0xf87e10fa45b515809e1e1e5fadc24fb97cfda8594f260137ce605031017b9cea`** |
| Receipt | **Successful, status 1** |
| Deployment/start block | **12230713** |
| Canonical block hash | `0xf09a2d62a5df9fa59a9732df0d3c897446aa7b7af971cac7a56289970207ba8c` |
| Gas used | **540290** |
| Effective gas price | **1125000000 wei = 1.125 gwei** |
| Actual fee | **607826250000000 wei = 0.00060782625 QIE** |
| Approved maximum deployment expenditure | **0.002 QIE** |
| Remaining latest/pending deployer balance | **0.099186113697178718 QIE / same** |
| Latest/pending deployer nonce after deployment | **1 / 1** |

Explorer links: [contract](https://mainnet.qie.digital/address/0xD3bE17242Db474B165E493A33f61cD4FFB674D92), [transaction](https://mainnet.qie.digital/tx/0xf87e10fa45b515809e1e1e5fadc24fb97cfda8594f260137ce605031017b9cea). Evidence below comes from independent RPC reads; explorer page rendering/source-code publication was not separately verified.

The observed fee equals the decrease from the pre-deployment balance **0.099793939947178718 QIE**. The contract creation value was zero. No additional outgoing nonce was consumed.

## Authorization and immediate preflight

The operator explicitly approved one creation transaction from the dedicated deployer on chain 1990, expected nonce 0 and address above, maximum expenditure 0.002 QIE. The operator provisioned the dedicated signer locally. Its derived public address was checked without printing the key.

The signer file `apps/contracts/.env.mainnet.local` is ignored by Git and has restricted Windows permissions. It remains a local plaintext secret file; it is not an API/bot/cloud configuration or public artifact. No private key, signed/raw transaction, recovery phrase or complete environment was logged, persisted in reports or passed as a command-line argument. Do not publish or share that file. No key is embedded in the deployment record.

The local file's authorization stayed **false** and its confirmation phrase stayed empty throughout. True authorization and the exact confirmation phrase were supplied only to the one child deployment process. The script's completion/failure finalizer and the orchestration finalizer reset authorization; the child exited and a fresh signer inspection confirmed disabled local authorization afterwards.

Immediately before invocation, RPC1 and RPC5 each verified:

- Chain 1990 and pinned genesis `0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa`.
- Latest/pending deployer balance **0.099793939947178718 QIE**, latest/pending nonce **0**, expected empty creation address and sufficient funds.
- Compiled creation estimate **540290 gas**, buffered limit **648348**, EIP-1559 fee cap **2.125 gwei** and buffered maximum cost **0.0013777395 QIE**, below the authorized ceiling.
- Successful funded full-envelope creation estimate and `eth_call` returning the expected deployed runtime bytecode.

Both agreed on common pre-submission block **12230702**, hash `0x74a8cc931a48ef2baf3cec298f6e66c73b23446867e10c2b2806e49f37d598cf`. The existing deployment script repeated its own two-endpoint preflight immediately before signing and submitting.

The Solidity source, Hardhat settings, dependency lockfile and deployment/preflight code matched published [`v0.8.0-mainnet-ready`](https://github.com/jexdox1997/QIE-Agentpay/tree/v0.8.0-mainnet-ready), commit `4b6cd332e3d9127d3ba63577d6aa34a0024ebddd`. No payment logic or source guard was changed. The earlier funded preflight also recompiled the artifact in memory to the exact reviewed bytes.

## Single submission and independent receipt evidence

The orchestration's no-overwrite execution gate and the script's attempt journal prevented automatic reinvocation. The existing script recorded the locally computed transaction hash before its single broadcast invocation. Submission completed successfully; no retry was attempted.

The script waited for at least **three confirmations**, then verified both RPCs. A separate bounded read-only reconciliation again verified the result:

| Verification endpoint | Confirmations at independent check | Receipt / canonical block / runtime / sender / nonce / balance |
| --- | ---: | --- |
| https://rpc1mainnet.qie.digital/ | **13** | Passed |
| https://rpc5mainnet.qie.digital/ | **15** | Passed |

Both agreed on the receipt block/hash, actual fee and latest/pending remaining balance. The separate verifier checked transaction hash, chain 1990, sender, nonce 0, null recipient for creation, zero value, exact creation calldata, signed transaction gas/fee maximum within the cap, successful receipt and expected contract address. It verified the receipt against the canonical block and compared exact deployed runtime hashes both at the creation block and at latest. Final latest/pending nonce 1/1 confirms the expected one outgoing transaction in the checked state.

Runtime bytecode: **2150 bytes**, Keccak-256:

`0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`

Creation bytecode: **2217 bytes**, Keccak-256:

`0x350788910ccbb2fa9c6719e2033b9455a350b1ac51d644990859524dbcb3599e`

Official endpoint agreement is not an independent light-client consensus proof or a promise against future reorganization. The application must continue canonical receipt verification when later activated.

## Records and preservation

- Public, strictly schema-compatible deployment manifest: [`apps/contracts/deployments/mainnet.json`](../apps/contracts/deployments/mainnet.json). It contains only verified chain/address/start block/transaction/block/runtime/genesis fields.
- Private ignored journal: `apps/contracts/deployments/mainnet-attempt.json`, terminal state **verified**, actual fee recorded. Preserve it; do not remove it to rerun deployment.
- Private ignored artifacts: `.checkpoint/phase102-final-preflight.json`, `phase102-execution.json`, `phase102-verification.json` and the operational orchestration helper. Only sanitized public outcomes were retained, not raw child output or signed transactions.
- Existing Testnet configuration, contract record, authoritative invoice database, AI ledger and all prior backups remain. Both SQLite integrity checks passed; all **50** Testnet compiled runtime files retained their fingerprints. No Mainnet database was initialized.
- Known Testnet API/bot/gateway/tunnel PIDs remained **14296 / 9840 / 15984 / 18404**. No service was restarted or switched. The public Quick Tunnel was already invalid before this deployment and remains a separate recovery issue; its local process being alive is not public availability.
- The AI ledger exactly matches the prior recovery snapshot: **six retained attempts and no new calls**. Natural rolling expiry currently displays **five** available requests; the operator-authorized remaining testing budget remains **four**. No quota reset or provider request occurred.
- The prior phase's contract typecheck and nine deployment-control tests passed. Deployment did not change application/contract source, and no additional full regression-suite run is claimed. New validation here is real Mainnet deployment and independent read-only verification.

## Current status and next gates

**Mainnet contract deployment is complete and independently verified. Mainnet end-to-end invoice/payment functionality is not yet live-verified.** No merchant/customer allocation was transferred, no invoice was created or paid, and Mainnet services/public frontend were not activated.

Separate approval is required before merchant/customer funding, isolated Mainnet service setup/database creation, a public network switch, wallet acceptance transactions, explorer source-verification publication, repository publication or hackathon submission. Any future deployer transaction uses a new nonce and new explicit scope; do not repeat this deployment command or clear its journal.

Remaining submission gates include actual Mainnet frontend connectivity, merchant/customer payment and Telegram acceptance, public URL reliability, video/team artifacts and entry approval. The contract deployment alone does not establish full hackathon eligibility or complete product acceptance.
