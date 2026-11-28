# Phase 10.1 — Funded Mainnet deployment preflight

November 28, 2026, Africa/Lagos. Measurements began **09:43 WAT**. **Read-only preparation only: no deployment, transfer, signature, broadcast, Gemini request, live network switch, service restart, commit or push. Deployment authorization remains disabled.** No private key was read, generated, requested in conversation or written by this phase.

## Result

The dedicated deployer is sufficiently funded for the quoted deployment plus the proposed merchant/customer acceptance allocations. Both official Mainnet RPCs agree on sender state and canonical evidence; funded deployment estimation and creation simulation passed independently.

**Financial readiness is not authorization.** Explicit deployment approval, local signer provisioning and an immediately repeated preflight are still required. Mainnet merchant/customer funding, payment testing and application activation require their own approval scopes.

## Official network and fresh canonical evidence

[Official network documentation](https://docs.qie.digital/getting-started-with-qie-blockchain/4.-access-mainnet-or-testnet) and [current developer guidance](https://www.qie.digital/developers) identify Mainnet **1990 / 0x7c6**, native QIE with 18 decimals and explorer https://mainnet.qie.digital/. The access page lists all five RPC hosts, with inconsistent ordinal labels and an older display symbol; this preflight uses the actual allowlisted URL strings and current currency guidance.

| Evidence | RPC1 | RPC5 |
| --- | --- | --- |
| Endpoint | https://rpc1mainnet.qie.digital/ | https://rpc5mainnet.qie.digital/ |
| Chain | 1990 | 1990 |
| Initial / final observed head | 12230120 → 12230128 | 12230126 → 12230128 |
| Latest / pending sender nonce | **0 / 0** | **0 / 0** |
| Latest / pending deployer balance | **0.099793939947178718 QIE / same** | **0.099793939947178718 QIE / same** |
| Sender account code | Empty, plain EOA | Empty, plain EOA |
| Funded full-envelope estimate/simulation | Passed | Passed |
| Fee history | Supported | Supported |

Both independently verified pinned genesis:

`0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa`

Both agreed on canonical block **12230117**, hash:

`0x4ed07d8b09c0e95e40832805497bbcdf16b16d7e3e8c4b7915665e2eded19b8a`

The heads advanced during the checks. Comparisons used one common historical height, not two unequal latest heads. Agreement of official endpoints is useful evidence, not an independent light-client consensus proof or an uptime guarantee. Requests were bounded, read-only and did not retry automatically.

## Deployer and bytecode

**Dedicated deployer:** `0x90Bc381D54eEcB2524e570dD81DbEa51C789a7a4`.

At nonce **0**, the predicted contract address is:

**`0xD3bE17242Db474B165E493A33f61cD4FFB674D92`**.

Both endpoints confirmed no code at this predicted address. This is a prediction, **not a deployed contract**. There is no Mainnet deployment record or attempt journal. The latest/pending nonce equality gives no evidence of an outstanding outgoing transaction. Do not send funding transactions from this deployer before nonce-0 deployment without repeating the preflight: any outgoing transaction changes the predicted creation address and invalidates the nonce approval.

Reviewed checkpoint: [`v0.8.0-mainnet-ready`](https://github.com/jexdox1997/QIE-Agentpay/tree/v0.8.0-mainnet-ready), commit **`4b6cd332e3d9127d3ba63577d6aa34a0024ebddd`**.

Nine relevant local files match the checkpoint after newline normalization: payment Solidity source, Hardhat config, contract package/lockfile, deployment helper, preflight and deployment scripts, Mainnet environment template and exported API ABI/runtime metadata. Only separate uncommitted documentation work exists outside that comparison.

An isolated **in-memory** compile using the existing build input and local Solidity **0.8.38+commit.1835d247** reproduced the artifact exactly. Optimizer 200 and Paris EVM target remain unchanged. No live served build was overwritten.

- Creation bytecode: **2217 bytes**; hash `0x350788910ccbb2fa9c6719e2033b9455a350b1ac51d644990859524dbcb3599e`.
- Runtime bytecode: **2150 bytes**; hash `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.
- Both funded `eth_call` creation simulations returned the exact expected runtime hash. No transaction was signed or sent.
- The payment contract and deployment guards were not modified. This is not a new independent contract audit.

## Refreshed fee quote

Both endpoints returned the same values:

| Item | Amount |
| --- | ---: |
| Current base fee | **1 gwei** |
| Current priority fee | **0.125 gwei** |
| Current gas price | **1.125 gwei** |
| Deployment estimate | **540290 gas** |
| Gas limit, 20% buffer rounded up | **648348 gas** |
| EIP-1559 max fee per gas, 2 × base + tip | **2.125 gwei** |
| Unbuffered estimate at current gas price | **0.00060782625 QIE** |
| Buffered maximum deployment fee | **0.0013777395 QIE** |
| Proposed explicit deployment spending cap | **0.002 QIE** |

The full EIP-1559 transaction envelope was independently estimated and simulated on each RPC. Gas remained within the proposed buffered limit; simulation returned expected runtime bytecode. No Testnet zero-tip or experimental local compatibility path was used. The spending cap is an approval ceiling, not an additional charge or guarantee of actual fees. Future preflight must fail if the required maximum exceeds it.

## Wallet allocations and total requirement

Both endpoints reported zero latest/pending balances for the proposed acceptance wallets. No funding transfer occurred.

| Role | Public address | Current Mainnet balance | Proposed allocation |
| --- | --- | ---: | ---: |
| Dedicated deployer | `0x90Bc381D54eEcB2524e570dD81DbEa51C789a7a4` | **0.099793939947178718 QIE** | Already funded; retain balance |
| Merchant | `0x745DEC0F5766fe154EFDeD735FC628023BF20863` | 0 QIE | **0.001 QIE** |
| Customer | `0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F` | 0 QIE | **0.002 QIE** |

Read-only estimation of each proposed plain funding transfer returned 21000 gas; a 20% buffered reserve uses 25200 gas, or **0.00005355 QIE** per transfer at the sampled fee cap. Two-transfer reserve: **0.0001071 QIE**. These estimates do not authorize transfers.

| Deployer budget | QIE |
| --- | ---: |
| Quoted maximum deployment + 0.003 allocations + two funding fee reserves | **0.0044848395** |
| Conservative reservation using the 0.002 deployment spending cap instead | **0.0051071** |
| Remaining after deployment at quoted buffered maximum | **0.098416200447178718** |
| Remaining after deployment using the full approved-cap reservation | **0.097793939947178718** |
| Remaining after quoted deployment + proposed allocations + funding fee reserves | **0.095309100447178718** |
| Remaining after full cap reservation + proposed allocations + funding fee reserves | **0.094686839947178718** |

For a proposed **0.001-QIE** invoice, prior isolated chain-1990 measurements model merchant creation at 143309 gas and customer payment at 92462 gas. At the current cap, 20% buffered fees are **0.000365438375 QIE** and **0.000235779375 QIE**. Merchant 0.001 QIE covers modeled creation; customer 0.002 QIE covers the invoice plus modeled payment gas. These are simulation-based acceptance estimates, not real Mainnet create/pay quotes against a deployed contract. Do not add these fees again to the deployer budget: they are paid from the allocated wallet balances. Invoice value settles to the merchant, while network fees are spent.

Funding is sufficient with ample reserve at these samples. Refresh prices, pending nonces, balances and complete simulations immediately before any separately approved action. No additional purchase is indicated by the observed balance.

## Secure local signer setup — instructions only

No dedicated signer file exists yet, and no private key was read. The existing deployment script needs the dedicated deployer's key only in its short-lived deployment process. Never use a Testnet-key fallback, API/bot environment, browser field, chat, command argument or log to supply it. It does not support hardware-wallet signing directly; use this software-signer path only if the operator accepts that local trust boundary.

1. In a private local PowerShell session, change to `apps/contracts`. Do not run with terminal transcription/screen recording or publish the terminal environment.
2. If absent, copy `mainnet.env.example` to **`apps/contracts/.env.mainnet.local`**. Git ignore protection was verified. Do not overwrite an existing file.
3. Edit only this dedicated ignored file locally, restricting access to the operator. Store public parameters below; **leave the key absent** and leave the two authorization fields disabled. The key can instead be entered through a secure prompt only after approval.

   ```dotenv
   CONFIRM_QIE_MAINNET_DEPLOYMENT=false
   QIE_MAINNET_DEPLOYMENT_CONFIRMATION=
   QIE_MAINNET_RPC_URL=https://rpc1mainnet.qie.digital/
   QIE_MAINNET_DEPLOYER_ADDRESS=0x90Bc381D54eEcB2524e570dD81DbEa51C789a7a4
   QIE_MAINNET_EXPECTED_NONCE=0
   QIE_MAINNET_MAX_DEPLOYMENT_COST_QIE=0.002
   ```

4. Do not add a private-key line. The future deployment prompt below avoids storing it in this file/history. The script checks the key-derived public address against the configured public deployer before submission.

No setup file, editor or key prompt was created/opened/executed by this phase.

### Exact read-only preflight command

After manually preparing that public-only file, from repository root:

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay\apps\contracts'
$env:CONFIRM_QIE_MAINNET_DEPLOYMENT = 'false'
Remove-Item Env:QIE_MAINNET_DEPLOYMENT_CONFIRMATION -ErrorAction SilentlyContinue
node --env-file=.env.mainnet.local .\node_modules\hardhat\dist\src\cli.js --network qieMainnet run .\scripts\preflight-mainnet.ts
```

The existing preflight consumes the public sender and compiled artifact, not a private key. The funded read-only preparation function behind it was executed on both RPCs in this phase. The deployment entry was **not** executed.

### Future explicit authorization and exact deployment command — DO NOT RUN YET

Required approval must identify **chain 1990**, dedicated sender, expected nonce **0**, deployment-only spending cap **0.002 QIE**, one contract deployment and independent RPC1/RPC5 verification. It does not authorize merchant/customer transfers or a live app switch. Repeat preflight immediately before approval execution; changed nonces/quotes require reassessment.

Only after that explicit approval, use a fresh private PowerShell session with the public-only file above and enter the dedicated key locally when prompted. **This block signs and broadcasts; it was prepared, not executed.**

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay\apps\contracts'
$mainnetKeyInput = $null
$env:CONFIRM_QIE_MAINNET_DEPLOYMENT = 'false'
try {
    $mainnetKeyInput = Read-Host 'Dedicated Mainnet deployer key (local only; hidden)' -AsSecureString
    $env:QIE_MAINNET_PRIVATE_KEY = [System.Net.NetworkCredential]::new('', $mainnetKeyInput).Password
    $env:QIE_MAINNET_EXPECTED_NONCE = '0'
    $env:QIE_MAINNET_MAX_DEPLOYMENT_COST_QIE = '0.002'
    $env:QIE_MAINNET_DEPLOYMENT_CONFIRMATION = 'DEPLOY_QIE_MAINNET_1990'
    $env:CONFIRM_QIE_MAINNET_DEPLOYMENT = 'true'
    node --env-file=.env.mainnet.local .\node_modules\hardhat\dist\src\cli.js --network qieMainnet run .\scripts\deploy-mainnet.ts
    if ($LASTEXITCODE -ne 0) {
        throw 'Deployment stopped. Do not retry; reconcile journal, hash, nonce and predicted code first.'
    }
}
finally {
    $env:CONFIRM_QIE_MAINNET_DEPLOYMENT = 'false'
    Remove-Item Env:QIE_MAINNET_DEPLOYMENT_CONFIRMATION -ErrorAction SilentlyContinue
    Remove-Item Env:QIE_MAINNET_PRIVATE_KEY -ErrorAction SilentlyContinue
    if ($null -ne $mainnetKeyInput) { $mainnetKeyInput.Dispose() }
}
```

Node 24's `--env-file` support was verified locally. Inherited environment values override the disabled file fields only inside this explicitly authorized future shell block. The key necessarily becomes plaintext in the isolated process environment for the software signer; hidden input prevents terminal/history disclosure but cannot defeat privileged local inspection or guarantee memory erasure. Close that deployment shell afterwards. Do not print its environment.

Existing controls require both authorization fields, exact nonce, sufficient latest/pending balance, correct chain/genesis, empty predicted address, validated bytecode simulation and spending ceiling. The attempt journal is written before signing/submission, submission is not retried automatically, and successful completion requires three confirmations plus independent receipt/canonical-code verification on both RPCs. The child script and shell `finally` restore disabled authorization. On uncertain submission, preserve the journal and reconcile both RPCs before seeking any retry approval.

## Validation, preservation and remaining blockers

- Contract typecheck passed; **nine Mainnet deployment-control regression tests passed**. The published 560-test baseline remains historical evidence; no new full-suite run is claimed for this read-only task.
- All 50 live Testnet runtime files retain their fingerprints. Known API, bot, gateway and tunnel processes remained alive. Neither populated environments nor existing databases/backups were modified by this preparation.
- Both SQLite integrity checks passed. The persistent ledger exactly matches the prior recovery ledger: six retained attempts, zero new requests. One historical reservation naturally aged out, so the application currently displays **five** rolling-window requests rather than four. The remaining authorized testing budget remains **four**; no quota reset or extra AI use is authorized.
- At about **09:45 WAT**, separate operational checks confirmed local API `/health` and `/ready` both HTTP 200, while the temporary public hostname failed DNS and cloudflared again reported `Unauthorized: Tunnel not found`. The exact Cloudflare-side invalidation cause remains unknown. No recovery/restart or public-origin switch was performed under this read-only authorization. Keep this distinct from funded Mainnet deployment readiness.
- **Deployment blockers:** explicit deployment approval is pending; dedicated signer must be supplied locally only at execution; repeat fresh preflight immediately beforehand. No observed funding/bytecode/nonce/canonical-chain blocker remained in this sample.
- **Acceptance/submission blockers:** merchant/customer wallets are not yet funded; no Mainnet contract or Mainnet acceptance exists; live switching remains unapproved; public-demo reachability needs a separate recovery decision if failure persists.

Private read-only measurement artifacts are `.checkpoint/phase101-preflight.json` and `.checkpoint/phase101-preservation.json`; they are ignored and not staged. Deployment authorization was never enabled. Await explicit deployment approval.
