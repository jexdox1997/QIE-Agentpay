# Phase 8.1 — Read-only Mainnet deployment preparation

November 27, 2026, Africa/Lagos. **No deployment, transfer, signing, broadcast, live switch, model request, commit or push was performed.** Mainnet authorization remains disabled. The dedicated deployer's public address is awaiting operator selection; it is not invented or derived from a private key here.

## Fresh network and bytecode verification

Official Mainnet identity: chain **1990 / 0x7c6**, explorer **https://mainnet.qie.digital/**. [Official network documentation](https://docs.qie.digital/getting-started-with-qie-blockchain/4.-access-mainnet-or-testnet) lists endpoints 1–5; the [current developer page](https://www.qie.digital/developers) and [wallet guide](https://docs.qie.digital/qie-wallet-integration-guide-for-websites) identify native QIE, 18 decimals. The older access page uses a legacy display symbol; current wallet/developer guidance is used for the UI. RPC1 and RPC5 remain the selected primary/independent verification pair.

Fresh bounded reads verified all five official RPC endpoints against chain 1990 and pinned genesis:

`0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa`

All five agreed on the same canonical block **12215705**, hash:

`0xf7d51ae88e166a553384e720057841694c75d39f3c8077ee29bbbc6189d125ee`

The head advanced during the checks. The initial RPC1/RPC5 heads were 12215708/12215715; canonical comparisons used the same historical height, not unequal latest-head samples. This verifies observed endpoint consistency, not a cryptographic light-client proof independent of the node operator.

Compiled `QIEInvoicePayments` evidence:

- Creation bytecode: **2217 bytes**, Keccak-256 `0x350788910ccbb2fa9c6719e2033b9455a350b1ac51d644990859524dbcb3599e`.
- Runtime bytecode: **2150 bytes**, Keccak-256 `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.
- Runtime hash matches the exported application ABI metadata.
- Solidity payment source matches the published checkpoint exactly. Compiler configuration remains Solidity 0.8.38, optimizer 200, Paris EVM target.
- Both selected Mainnet RPCs estimate **540290 gas** for compiled creation bytecode. This is an unsigned read-only estimate, not an on-chain contract.

## Wallet selection and funding amounts

Recommend a **fresh dedicated account in the operator's existing self-custodied wallet**, used solely for Mainnet deployment. It should be separate from merchant/customer and the existing Testnet deployer. Creating/selecting it is an operator action in the wallet; only its public address is needed for this preflight. No private key or seed should be entered in Telegram/chat or logs. No account/key was generated here.

| Role | Public address | Observed Mainnet balance | Recommended funding target |
| --- | --- | ---: | ---: |
| Dedicated Mainnet deployer | **Pending operator-supplied public address** | Not yet checkable | **0.002 QIE** |
| Merchant | `0x745DEC0F5766fe154EFDeD735FC628023BF20863` | **0 QIE** | **0.001 QIE** |
| Customer | `0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F` | **0 QIE** | **0.002 QIE** |

RPC1/RPC5 agree that merchant/customer latest and pending nonces are **0/0**, and latest/pending balances are zero. No funding action is authorized by this table. Amounts are native **Mainnet QIE on chain 1990**, not Testnet tokens or wrapped QIE on another chain.

The existing Testnet deployer `0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72` also has zero Mainnet balance and nonce 0/0. At nonce zero it predicts **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, the current Testnet contract address. That address currently has no predicted deployment code on Mainnet, but the implementation deliberately rejects reuse of the Testnet contract's address. This is an application isolation policy, not a claim that EVM addresses cannot legitimately repeat across chains. Use a different dedicated deployer rather than spending a nonce or weakening the guard to bypass it.

The merchant/customer addresses are for acceptance roles, not automatically approved deployment accounts. Their unsigned nonce-zero creation predictions were checked only to verify the reader/math; neither was deployed. The actual dedicated deployer must be checked for owner-confirmed address, balance, latest/pending nonce, predicted address, empty predicted code and funded simulation after its public address is supplied.

## Current fee and total funding calculations

Both RPC1 and RPC5 reported:

- Base fee **1 gwei**, priority fee **0.125 gwei**, gas price **1.125 gwei**.
- EIP-1559 cap = `2 × base fee + priority` = **2.125 gwei**.
- Deployment gas **540290**; ceiling with 20% gas buffer = **648348**.
- Estimated unbuffered deployment fee at base + priority: **0.00060782625 QIE**.
- Maximum buffered deployment fee at the sampled cap: **0.0013777395 QIE**.

Proposed deployment spending cap for eventual explicit approval: **0.002 QIE**, distinct from permission to spend it. Any fresh preflight above this cap must stop; the script does not raise the cap automatically.

| Budget item | Gas evidence | Buffered gas | Maximum sampled fee |
| --- | --- | ---: | ---: |
| Deployment | Live Mainnet estimate, 540290 | 648348 | **0.0013777395 QIE** |
| Invoice creation | Last isolated chain-1990 test, 143309 | 171971 | **0.000365438375 QIE** |
| Payment | Last isolated chain-1990 test, 92462 | 110955 | **0.000235779375 QIE** |

Modeled total gas funding: **0.00197895725 QIE**. Including a **0.001-QIE** acceptance invoice principal: **0.00297895725 QIE**. Creation/payment measurements are simulations, not live estimates against a deployed Mainnet contract. Random invoice calldata and network state can change gas usage; repeat real estimates after deployment. This is not a guaranteed absolute minimum.

Recommended delivered allocation is **0.005 QIE total** across the three wallets. If one EOA funds all three using plain native transfers, reserving `3 × 25200 gas × 2.125 gwei` adds **0.00016065 QIE**, giving a recommended funding-source budget of **0.00516065 QIE** at this sampled cap. The transfer reserve includes a 20% gas buffer; unused gas/cap is not automatically charged. Funding-source availability and its own nonce/balance have not been checked because no funding source was designated or transfer authorized. If organizers fund wallets directly, their transfer fees are external to the requested delivered allocation.

## Organizer funding research

The [official hackathon page](https://hackathon.qie.digital/), [QIE hackathon landing page](https://www.qie.digital/hackathon), FAQ/developer pages and [official faucet](https://www.qie.digital/faucet) were checked. **No public guarantee of automatic Mainnet gas tokens for participants was confirmed.** The faucet expressly supplies **Testnet chain 1983** tokens only; it cannot fund these Mainnet balances.

An older [official EVM/developer page](https://www.qie.digital/evm-compatible-blockchain) mentions a general Developer Grant Program. That is not evidence of an immediately available hackathon Mainnet gas allowance, an approved allocation or a payout before the deadline. Do not rely on it as received funding.

The official hackathon publishes **info@qie.digital** and official community links for support. The operator can ask whether a small Mainnet allocation is available, providing the project/repository, chain 1990 and the three public addresses after the dedicated deployer is selected. **No email, Telegram message, application or funding request was sent by this agent.** Confirm any response through official channels; never provide keys/seeds, make a deposit or pay a fee to claim developer support.

The official deadline is **23:59 CET on November 30, 2026**, also **23:59 WAT/Africa-Lagos**. Grant/funding response timing is unconfirmed; do not assume receipt in time. Zero-cost hosting/AI does not eliminate native Mainnet gas expenditure.

## Nonce, cap and authorization controls

The accepted implementation was reviewed and its deployment-control suite rerun: **9 tests passed**, with contract typecheck passing. The full implementation baseline remains **560 passing tests** and all four builds/typechecks; no application source changed in this read-only preparation phase.

Deployment cannot begin without all of these independent gates:

1. `CONFIRM_QIE_MAINNET_DEPLOYMENT=true` plus exact confirmation phrase `DEPLOY_QIE_MAINNET_1990`. Defaults/templates stay false, and no flag was enabled here.
2. Explicit expected nonce and positive QIE spending cap; actual latest/pending nonce must agree on both official endpoints. The actual deployer nonce remains **unverified until its public address is supplied**; zero is not pre-approved merely because a wallet is new.
3. A dedicated private key manually configured locally, matching the approved public sender. No Testnet-key fallback exists. No key was read/generated for this preflight.
4. Adequate latest/pending balance on both endpoints and successful funded full-envelope estimate/creation runtime simulation. A zero-balance fee quote is **not** a funded simulation pass.
5. Empty predicted address, isolated Mainnet deployment identity and no existing final record or attempt journal.
6. A no-overwrite journal, computed hash recorded before submission, no automatic submission retry, three confirmations and independent receipt/code/canonical block verification through both RPCs.

No Mainnet deployment record, attempt journal or invoice database exists. No Mainnet key storage was created. The authorization function rejects missing flags before reading any deployment key. If future submission is uncertain, reconcile hash, pending/latest nonce and predicted code before any separately authorized retry.

## Testnet preservation and checkpoint proposal

API **16700**, bot **8060**, gateway **17028** and tunnel **13936** remain untouched. The Testnet public origin/configuration, authoritative invoice database and all backups/recovery files are preserved. All 50 runtime-file fingerprints match; both database integrity checks pass; the AI allowance remains **four**. No services were restarted and no live AI was invoked.

The [Mainnet readiness checkpoint proposal](PHASE8-CHECKPOINT.md) contains the exact proposed source/test/template/documentation manifest and review boundary. Nothing is staged, committed, tagged or pushed. Exclusions include populated environments, all credentials, SQLite/AI ledgers, backups, logs, generated output, `.checkpoint/` scripts/recovery and the stale historical `docs/GIT-CHECKPOINT.md` review artifact.

**Remaining pre-deployment blockers:** dedicated deployer public-address selection, owner confirmation, actual sender nonce/prediction checks, funding/source approval, successful funded simulation and explicit Mainnet deployment approval. No permission to transfer, deploy, switch the public application or publish a checkpoint is inferred from accepting this report.
