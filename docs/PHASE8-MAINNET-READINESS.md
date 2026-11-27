# Phase 8 — QIE Mainnet readiness and migration

November 27, 2026, Africa/Lagos. **Mainnet-capable source, isolated profiles, deployment guards and regression coverage are implemented. The live application remains the verified public Testnet demo. Mainnet deployment, funding, activation and real payment acceptance remain unapproved and unperformed.** Mandatory Mainnet submission functionality cannot be claimed live until those remaining gates pass.

## Phase 7 acceptance and live-runtime preservation

The operator answered the separate-browser acceptance question **“Passed; I’ll provide details”**, covering chain 1983, wallet/API balance agreement, bytecode verification and read-only preview. This is operator-reported real-browser evidence, not an automated extension observation; numerical preview details were not supplied. The live database now contains five invoices, consistent with the additional unsigned Phase 7 preview preparation, and still three submitted transaction records. No new on-chain transaction is inferred from preparation.

The existing API **16700**, bot **8060**, gateway **17028** and tunnel **13936** were preserved. Public origin remains `https://emission-soc-briefs-italiano.trycloudflare.com`; no origin/upstream/network or public application switch occurred. Both SQLite integrity checks passed and the ledger retains **four AI requests** in the original window. All **50** existing API/bot/web runtime files remained byte-for-byte unchanged during candidate builds. Existing databases, backups and recovery files were not restored, migrated, reset or deleted.

To protect the working demo, API/bot candidate builds were directed to `.checkpoint/phase8-build/{api,bot}`, and the web build gained an explicit workspace-confined `QIE_WEB_BUILD_DIR` override, directed to `.checkpoint/phase8-build/web`. The normal default build paths remain compatible. These isolated outputs are validation artifacts, not a new running deployment; an eventual approved installation must build/run in the normal package layout with its dependencies and wallet assets.

## Official Mainnet identity and read-only evidence

The [official QIE developer page](https://www.qie.digital/developers) confirms Mainnet chain **1990 / 0x7c6**, native **QIE, 18 decimals**, RPC `https://rpc1mainnet.qie.digital` and explorer `https://mainnet.qie.digital`. The [official QIE Wallet guide](https://docs.qie.digital/qie-wallet-integration-guide-for-websites) lists Mainnet RPC1 through RPC5 and explicitly warns against obsolete chain IDs **5656** and **9731**. Wallet integration remains EIP-1193 with separate EIP-6963 provider discovery and explicit wallet approval.

Bounded read-only requests to all five official RPCs succeeded: chain ID, head, genesis, base fee, gas price, priority-fee method and fee history. Each reported the same genesis hash:

`0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa`

This actual genesis is pinned in Mainnet verification. RPC1 and RPC5 are the configured runtime/deployment pair; RPC2–4 are documented observed alternatives rather than silently added retries. Independent source/endpoint consistency is useful evidence but is not an independent consensus/light-client proof or a guarantee against collusion of official infrastructure.

| Measured Mainnet sample | RPC1 | RPC5 |
| --- | ---: | ---: |
| Chain check | 1238 ms | 845 ms |
| Head | `0xba638e` | `0xba6390` |
| Compiled deployment estimate | **540290 gas** | **540290 gas** |
| Base fee | **1 gwei** | **1 gwei** |
| Priority fee | **0.125 gwei** | **0.125 gwei** |
| Gas price | **1.125 gwei** | **1.125 gwei** |
| Fee history | Supported | Supported |

RPC4 also returned a mined type-2 transaction sample. Only its fee/type fields were retained; no signed transaction was logged. EIP-1559 is supported by the observed network. Existing generic explicit fee selection can construct a valid Mainnet envelope without borrowing the Testnet zero-tip workaround. That workaround remains restricted to chain 1983. Local QIE estimation fallback and experimental compatibility remain restricted to verified Hardhat 31337.

The public development/deployment addresses below all reported **zero Mainnet QIE** through RPC1 and RPC5:

- Existing Testnet deployer: `0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72`.
- Merchant: `0x745DEC0F5766fe154EFDeD735FC628023BF20863`.
- Customer: `0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F`.

No private key was needed/read for these balance or gas probes. These addresses were observed for readiness only; no authorization to reuse the Testnet deployment key on Mainnet is implied. Choose a dedicated Mainnet deployment wallet explicitly. No keys/wallets were created by this phase.

## Codebase audit and implementation

| Area audited | Prior restriction | Implemented result |
| --- | --- | --- |
| API config, chain reader, fee validation | Supported only 31337/1983 | Explicit 1990 support with distinct naming and unchanged verification checks |
| Runtime RPC pool | Hardcoded Testnet chain/address/deployment anchor | Injected deployment identity; Testnet remains the default; Mainnet requires its own chain, deployment receipt, block, code and pinned genesis |
| API startup | Testnet backup selection only | Separate Mainnet entry/profile; two official Mainnet readers use existing deadlines, circuit breakers, call limits and pinned operation semantics |
| Storage inspection/startup | Testnet/local invoice IDs only | Supports 1990; inspects every existing row against active deployment before opening a store; rejects cross-deployment data |
| Mainnet data paths | No separate profile | Dedicated `invoices-mainnet*.sqlite` filename, regular file, explicit creation flag; non-Mainnet config rejects Mainnet-named storage |
| Telegram schemas/types | Rejected chain 1990 / Mainnet name | Strict supported-name/chain pairing, expected-chain validation and Mainnet naming |
| AI facts/routing | Balance name fallback mislabeled non-Testnet as local | Mainnet balance/network facts come exclusively from the verified API; model schema/tool limits unchanged |
| Bot startup | Testnet entry hardcoded 1983 and localhost defaults | Separate Mainnet entry requiring activation and authenticated API/contract/origin verification before polling |
| Wallet interface | Chain allowlists, switch/add and labels excluded Mainnet | 1990 allowlists, official network parameters, real-QIE notice, Mainnet connection indicator and three-confirmation configuration check |
| Mainnet payment alerts | Generic verified-QIE text | Verified Mainnet notification explicitly names chain 1990 / real QIE; authorization and receipt checks retained |
| Contract tooling | Testnet-only public deployment/preflight | Separate Mainnet read-only preflight, explicit guarded deployment entry, official RPC selection and journal-based uncertainty fence |
| Build tooling | Web build always wrote live `dist` | Optional workspace-confined candidate output; no live bundle replacement |

Testnet-only launchers, cloud profiles, deployment/funding records and URLs intentionally remain Testnet-specific; they are not blanket-replaced. The existing paid Render blueprint is not activated or repurposed. Hardhat 31337 and its tests remain. A separately named **in-memory** `qieMainnetSimulation` (chain 1990) is used only by tests. The optional public Hardhat Mainnet profile has no configured accounts; only the guarded dedicated deployment entry may access a manually configured Mainnet deployment key.

Principal implementation files: API `mainnet-profile.ts`, `mainnet-server.ts`, `config.ts`, `server.ts`, `rpc-reliability.ts`, `storage.ts`, chain/fee/service modules; bot `mainnet-main.ts`, `main.ts`, API/config/command/AI label modules; wallet network/config/view/fee validators and build script; contracts `mainnet-deployment.ts`, `preflight-mainnet.ts`, `deploy-mainnet.ts`, Hardhat config; package script entries and dedicated `mainnet.env.example` templates for API, bot and contracts. Regression files are `apps/{api,bot,web}/test/mainnet.test.ts` and contract Mainnet deployment/integration tests. No Solidity payment logic changed.

## Mainnet activation and deployment safety

All Mainnet settings are templates/source only; no populated environment was edited. New profiles do not implicitly load a Testnet environment. Mainnet requires:

- `QIE_MAINNET_RUNTIME_ENABLED=true` only after separate activation approval.
- A verified `QIE_MAINNET_DEPLOYMENT_FILE`, generated after real deployment; no fake address/anchor or Testnet deployment fallback is provided.
- Strict record fields: chain 1990, nonzero distinct contract address, positive deployment block, transaction/block hashes, exact compiled runtime hash and pinned Mainnet genesis.
- Correctly matching address/start-block overrides, official RPC1/5, production HTTPS security, loopback host and a strong server-side BOT_API_TOKEN.
- At least **three confirmations**, with receipt, log and canonical block evidence still required. Three is a conservative policy, not a promise that reorganizations cannot occur.
- Dedicated Mainnet SQLite path, with `QIE_MAINNET_ALLOW_EMPTY_DATABASE=false` by default. First creation needs explicit approval; restore that setting to false in the future launch profile after initialization. Never restore Testnet invoices into it.
- Mainnet bot expected chain 1990, private Mainnet API URL and exact public HTTPS origin. Preserve the existing AI ledger; do not create a new per-network AI allowance. Stop/drain the existing singleton bot before any approved network switch.

No Mainnet deployment record, attempt journal or application invoice database exists now. Startup fails closed without the record/activation. Invoice and Telegram authorization domains include chain and contract, and Mainnet cannot accept the Testnet record/address.

The dedicated deployment entry additionally requires both:

```text
CONFIRM_QIE_MAINNET_DEPLOYMENT=true
QIE_MAINNET_DEPLOYMENT_CONFIRMATION=DEPLOY_QIE_MAINNET_1990
```

It also requires a dedicated Mainnet key matching the explicit public sender, an explicit expected nonce and a positive maximum deployment-cost cap. Defaults/templates leave authorization **false**. The script never reads a Testnet key as fallback and never loads a Testnet environment.

Before signing, both official endpoints must pass chain/genesis, sender/balance, latest/pending nonce, empty predicted-address code, fee/gas and full-envelope creation-runtime simulation checks. Sufficient funding and successful complete simulation are mandatory on both endpoints, not inferred from a fee-only quote. Reusing the Testnet contract's predicted address is rejected before signing; a fresh dedicated Mainnet deployer avoids that ambiguity. The spend cap is checked before signing.

A no-overwrite attempt journal is written before signing/submission and the locally computed transaction hash is persisted before broadcast. A timeout/error leaves the journal and blocks automatic retry. No signed/raw transaction or key is persisted/logged. Successful deployment requires three confirmations and independent receipt, canonical block and exact runtime-code checks through both RPCs before the public record is written. An existing final record or any attempt journal prevents accidental redeployment. Authorization is reset to false in the child process on completion/failure; future operator shell flags must also be restored in a `finally` block.

The deployment entry was **not executed** in this phase. Its guards/read-only preparation were tested with mocks; no Mainnet signature or broadcast was produced. Uncertain future submission must be reconciled by hash, both sender nonces and predicted address before any separately approved retry.

## Fee estimates and minimum funding model

The new read-only preflight was executed through both configured Mainnet endpoints using the merchant's **public address only**. Both returned:

```text
chainId: 1990
nonce: 0
deployment gas: 540290
20% buffered gas: 648348
EIP-1559 fee cap: 2.125 gwei
maximum buffered deployment fee: 0.0013777395 QIE
balance: 0 QIE
sufficient: false
simulationVerified: false
```

Its nonzero exit status correctly indicates insufficient readiness; it is not an RPC incompatibility. Fee-free creation estimation can quote required funding for an empty wallet, but funded complete-envelope simulation is not marked successful or skipped for actual deployment. The reported predicted address was only an unsigned derivation, not a deployed contract or an approved deployer selection.

At the sampled effective price of 1.125 gwei, the unbuffered deployment estimate is **0.00060782625 QIE**. The cap doubles base fee and includes a 20% gas limit buffer; unused gas/fee cap is not automatically the actual charge. Fees must be repeated immediately before any approved transaction.

The isolated chain-1990 integration measured 143297 gas for invoice creation and 92450 for payment. These are **simulated EVM measurements**, not real Mainnet invoice estimates. In-memory deployment used 540430 gas, illustrating that local/Mainnet estimates can differ.

| Operation | Evidence | 20% gas buffer | Cost at sampled 2.125-gwei cap |
| --- | --- | ---: | ---: |
| Deploy | Mainnet read-only estimate, 540290 gas | 648348 | **0.0013777395 QIE** |
| Create invoice | Isolated simulation, 143297 gas | 171957 | **0.000365408625 QIE** |
| Pay invoice | Isolated simulation, 92450 gas | 110940 | **0.0002357475 QIE**, plus invoice value |

Modeled aggregate gas funding is **0.001978895625 QIE**; with a **0.001-QIE** test payment, aggregate starting funds are about **0.002978895625 QIE**, excluding transfers used to fund the accounts. This is not a fixed protocol minimum or a guaranteed future quote.

A practical conservative allocation to deliver after separate approval is **0.002 QIE to a dedicated deployer**, **0.001 QIE to the merchant**, and **0.002 QIE to the customer**: **0.005 QIE total**, plus funding-transfer fees. The invoice principal settles directly to the merchant; gas is the network expenditure. No fiat price/conversion or purchase recommendation is assumed. Zero-cost hosting/AI does not make real Mainnet gas free. None of these amounts was transferred.

## Validation results

| Component | Tests passed | Typecheck | Build |
| --- | ---: | --- | --- |
| Contracts | **87** | Pass | Pass |
| API | **165** | Pass | Pass, isolated output |
| Bot | **109** | Pass | Pass, isolated output |
| Wallet interface | **199** | Pass | Pass, isolated output |
| **Total** | **560** | **All pass** | **All pass** |

The prior 534-test suite is preserved; 26 additional tests cover Mainnet activation/identity/storage boundaries, RPC replacement and disagreement, Mainnet fee selection/revert rejection, bot facts/name-chain agreement, wallet wrong-chain/configuration/add-network behavior, deployment authorization/nonce/caps/creation simulation and unfunded-readiness reporting, plus full isolated invoice-to-payment recovery. An obsolete test rejecting chain 1990 was updated to reject an actually unsupported chain (1). The existing Hardhat `network.connect()` deprecation warning remains non-failing.

The isolated integration verifies merchant-only creation, exact-value payment, underpayment and duplicate rejection, expiry, receipt/log/canonical confirmation, scoped notification authorization, restart-safe outbox handling and prevention of duplicate Telegram delivery. It uses an in-memory chain and captured notifier; it neither accesses the existing Hardhat service nor sends Telegram/model requests. It does **not** prove real Mainnet wallet UI, deployed contract receipts or actual Mainnet Telegram notification delivery.

Fresh npm audits report zero vulnerabilities for API/bot/web and the existing five high package findings in contract development tooling tracing to the same Zod advisory (audit F12). No dependencies/lockfile roots were changed. Full source/history scanning covered **181 eligible project files and 246 historical Git blobs**, with **zero secret findings, zero sensitive proposed/history paths and zero staged files**. A separate scan of **53 candidate build files** found zero matches against configured local credentials held only in memory. Ignore rules continue excluding environments, invoice/AI data, backups, logs and operational recovery files. Git whitespace checks passed. Heuristic scans cannot guarantee detection of every encoding; no staged-content scan/commit is claimed.

## Financial/security review and limitations

The unchanged contract uses explicit merchant ownership, nonzero amounts/IDs, expiry validation, duplicate prevention, exact native value, checks-effects-interactions and OpenZeppelin reentrancy protection. Settlement to the merchant is atomic; a receiver rejection rolls back payment state/value but still costs the payer gas. A malicious merchant callback can consume gas or reject settlement. There is no admin, upgrade, pause, escrow, withdrawal or refund function. Incorrect recipient/amount/expiry and transactions to the wrong contract/network can cause irreversible loss; review every wallet preview. Forced/unintended native value at the contract has no recovery function. There is no independent professional audit or insurance claim.

Public invoice/payment metadata is observable on chain. Authorization grants and Telegram routing/outbox state need persistent private storage/backups, not blockchain-only recovery. Exactly-once external Telegram delivery remains impossible; uncertain deliveries require conservative reconciliation. Mainnet RPC outages/disagreement fail closed and may reduce availability. The temporary tunnel is not production hosting and is not a stable submission URL without an operational plan. Existing Gemini free-tier/privacy/budget limits remain.

No Hardhat or Testnet compatibility exception is enabled on Mainnet. In particular, genuine EVM reverts, wrong chains, insufficient balances, missing receipts and mismatched anchors cannot be bypassed by a backend estimate. The active-network model output never supplies balances, hashes or payment confirmations; those come from the verified backend and strict expected-chain validation.

## Exact validation commands and future migration gates

Safe existing read-only Mainnet preflight (no key required):

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
$env:CONFIRM_QIE_MAINNET_DEPLOYMENT='false'
$env:QIE_MAINNET_DEPLOYER_ADDRESS='0x745DEC0F5766fe154EFDeD735FC628023BF20863'
try { npm.cmd --prefix apps/contracts run preflight:mainnet }
finally { Remove-Item Env:QIE_MAINNET_DEPLOYER_ADDRESS; $env:CONFIRM_QIE_MAINNET_DEPLOYMENT='false' }
```

That public address is a quote sender only, not authorization to deploy from the merchant wallet. Funded deployment must use the separately approved dedicated sender.

To repeat candidate checks without touching the active runtime, the ignored operational validator runs each package's typecheck/tests and writes candidate outputs:

```powershell
foreach ($app in 'contracts','api','bot','web') {
    powershell.exe -NoProfile -File .checkpoint/phase8-final-validation.ps1 -App $app
    if ($LASTEXITCODE -ne 0) { throw "Validation failed: $app" }
}
```

For clean-checkout validation, use each package's ordinary `npm ci`, typecheck, tests and build in a separate checkout, never its default build destination on the working demo. The ignored validation artifacts/operational scripts are not release dependencies.

Required approvals/actions before mandatory Mainnet functionality can be submitted:

1. Operator chooses a dedicated Mainnet deployment wallet and authorizes funding. Configure its key only in ignored dedicated local storage/environment; never browser assets, Telegram or API/bot environments. The supplied `mainnet.env.example` files are templates, not populated configurations.
2. Repeat read-only preflight after funding, validate exact nonce/spend cap and successful funded full-envelope simulation through both RPCs. Obtain explicit **Mainnet contract deployment approval**. Only then use `npm.cmd --prefix apps/contracts run deploy:mainnet` with the two confirmation flags, expected nonce and cap; reset flags afterwards. Reconcile any uncertainty before retrying.
3. Independently verify the real deployment and its generated public record. Build the approved candidate into its intended package layout without replacing the live Testnet runtime prematurely. Initialize only the separate Mainnet DB under explicit first-start approval. Retain Testnet data/backups and the same AI ledger.
4. Start an isolated Mainnet API on **127.0.0.1:3001**, with approved production HTTPS origin/proxy/internal-peer settings and the verified record. Verify readiness, deployed code/anchors and read-only wallet/fee behavior. Do not switch the public gateway yet. No Testnet invoice is migrated to Mainnet; prepare new invoices there.
5. Obtain separate approval for Mainnet end-to-end invoice/payment transactions, with explicit small amounts, merchant/customer accounts and fee caps. Verify actual wallet approval, correct/incorrect/duplicate handling, canonical receipts, direct settlement and scoped real Telegram notifications. Automated simulations cannot replace this gate.
6. Only after Mainnet readiness and the approved live checks pass, obtain explicit public-application switch approval. Keep the same zero-cost Cloudflare/Caddy architecture, change the gateway's upstream to the verified Mainnet service, update the bot's private Mainnet API/public origin profile, drain the Testnet bot and start exactly one Mainnet poller. Repeat public security and separate-browser checks; preserve the Testnet runtime for rollback. Do not spawn a second bot sharing the same token or reset the AI allowance.
7. Obtain Git checkpoint/publication and hackathon submission approval separately. No commit, push, new tunnel, paid service or live public switch occurred here.

**Current remaining blockers:** zero funded Mainnet development/deployer balances; no authorized Mainnet deployment or verified real contract record; real Mainnet wallet/payment/notification acceptance not yet possible; and no live-switch approval. Existing Testnet public demo remains available. Mainnet financial actions cannot be performed solely to meet the November 30 deadline without the required approvals.
