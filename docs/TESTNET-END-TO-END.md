# QIE AgentPay Testnet end-to-end configuration

Configured and activated on 24 November 2026. No new blockchain transaction, funding transfer, signature, deployment, reset or GitHub push was performed during this task. Deployment authorization remains false. The API and bot are running in Testnet mode; the balances in the configuration snapshot below were subsequently funded by a separately authorized operation: [funding result](TESTNET-FUNDING.md). Current balances are merchant 0.01 QIE and customer 0.05 QIE. Invoice creation/payment still await explicit transaction approval.

## Active profile

- QIE Testnet: chain 1983, currency QIE (18 decimals).
- Primary RPC: https://rpc4testnet.qie.digital/ ; backup: https://rpc5testnet.qie.digital/ .
- Contract: `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`.
- Deployment start block: 9943672; invoice confirmation requirement: 2.
- Runtime hash: `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.
- Separate durable SQLite database: `apps/api/data/invoices-testnet.sqlite` (absolute path resolved by the launcher, stable across working directories and restarts).
- API and signing interface: http://127.0.0.1:3000/wallet/ . No separate web server is needed.
- Existing paired API/bot authentication and Telegram credentials are loaded quietly from the existing `.env.local` and `.env` files. They were not rewritten or displayed. Deployment private keys are not needed by either application.

`apps/api/src/testnet-server.ts` and `testnet-profile.ts` pin this deployment and verify chain, runtime bytecode, successful deployment receipt and canonical deployment block before opening the API. Initial transport/read availability failure permits selecting backup RPC 5; an explicit chain/bytecode/receipt mismatch fails closed. The selected RPC is pinned for that API process. Runtime failures do not automatically retry a transaction; restart the API to reselect an available verified read endpoint.

`apps/bot/src/testnet-main.ts` verifies the API's network, QIE currency, exact contract, start block, confirmation requirement and disabled experimental mode before normal polling. The client rejects mismatched chain responses after startup. `/start` and `/help` explicitly identify QIE Testnet, chain 1983 and test QIE. `/network`, `/balance`, invoice and payment messages use QIE labels.

The web interface already selects QIE Wallet first when detected and retains the separate MetaMask option. All local estimation compatibility paths are blocked on Testnet: both consent inputs are disabled, stripped-envelope retries are disabled, backend compatibility estimates are rejected before provider access, and the experimental local API endpoint remains closed. Read-only diagnostics and ordinary full wallet estimation remain available.

## Actual live verification

- The existing deployment was independently reverified through RPC 4 and RPC 5, including exact creation transaction, successful receipt, canonical block and compiled runtime hash. This used reads only and refreshed the public verification record.
- Both RPCs reported the following latest and pending account balances:

| Account | Public address | Testnet balance |
| --- | --- | --- |
| Merchant | 0x745DEC0F5766fe154EFDeD735FC628023BF20863 | **0 QIE** |
| Customer | 0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F | **0 QIE** |

- Current gas price at the balance checks was 7 wei/gas on both endpoints. This is a live node reading, not a promised future fee.
- Active `/api/network` returned QIE Testnet, 1983, QIE. `/api/invoice-config` returned the pinned contract/start block, two confirmations and `experimentalLocalCompatibility: false`.
- Both public balance API reads returned 0 QIE on chain 1983.
- A single unsigned 0.001 QIE readiness invoice was prepared through HTTP. It remains `prepared`, `confirmed: false`, `payable: false`, with no payment transaction. Its unsigned create action has zero native value. No Telegram notification subscription was requested for this smoke invoice.
- Smoke invoice ID: `0xedd29ec3fda0bbadb2861c44ad13a36e15f4d5bc79707fbbe2701cc0c42d3a27`. The preparation expires one hour after the smoke test; prepare another when it expires rather than trying to submit an expired invoice. It is **not an on-chain invoice**.
- A fresh read-only SQLite connection verified that this preparation persisted in the separate Testnet database.
- The served HTML includes both wallet options. Real wallet connection, fee preview and wallet approval on Testnet still require manual browser verification; no wallet popup was approved or transaction requested by this task.
- The verified previous local API/bot processes were stopped and replaced by Testnet launchers. Hardhat was untouched and still reports chain 31337, block 1. The original local invoice database remains present, and all local launch commands/configuration remain available.
- Testnet bot startup logs confirm its API guard passed and long polling started. No live Telegram message was sent by the agent to verify replies; reply formatting was checked with mocked Telegram tests.

Background API/bot PIDs are saved in ignored `apps/api/data/testnet-processes.json`; sanitized stdout/stderr logs are alongside it. Do not start duplicate bot pollers. The verified launch initially used API PID 27536 and bot PID 17680; the saved record is authoritative for that launch, and process identity must always be checked before stopping a PID.

## Funding recommendation — no funding performed

For an initial demo with 0.001 QIE invoices:

- Merchant: **0.01 test QIE** for repeated invoice creation fees and margin.
- Customer: **0.05 test QIE** for invoice values plus fees; budget value plus fees for every payment. This supports dozens of 0.001-QIE payments at the observed tiny fees, not a guarantee of future fee levels.

These are practical development balances, not minimum fee requirements. The merchant sends zero QIE when creating an invoice, but still needs native QIE for gas. The customer needs the exact invoice amount plus gas. Recheck live estimates after funding.

The official [Testnet faucet](https://www.qie.digital/faucet) advertises 2 test QIE per day, which exceeds these suggested balances. No faucet request or transfer was made. Any funding and subsequent merchant/customer signing still require explicit approval. Never transfer directly to the payment contract as a substitute for payInvoice.

## Exact PowerShell restart commands

Run from the repository root. The Testnet launchers load the existing credentials and set the public profile themselves; there is no need to copy environment values or change the Hardhat launchers.

First stop the currently running background Testnet services from this task, checking that their identities still match the saved IDs. This block stops only those two specific Testnet entry points and does not stop Hardhat:

```powershell
$workspace=(Resolve-Path .).Path
$state=Get-Content .\apps\api\data\testnet-processes.json -Raw | ConvertFrom-Json
$entries=@(
    @{Id=[int]$state.botPid; Script=(Join-Path $workspace 'apps\bot\dist\testnet-main.js')},
    @{Id=[int]$state.apiPid; Script=(Join-Path $workspace 'apps\api\dist\testnet-server.js')}
)
$targets=@()
foreach($entry in $entries){
    $process=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$entry.Id)
    if($process){
        if($process.Name -ne 'node.exe' -or -not $process.CommandLine.Contains($entry.Script)){
            throw 'Saved process identity changed; no automatic stop is safe.'
        }
        $targets+=$process.ProcessId
    }
}
foreach($target in $targets){ Stop-Process -Id $target }
```

Once you restart in the foreground below, use Ctrl+C in the relevant terminal for subsequent stops. Those foreground npm launches are not recorded by the previous background PID file.

**Terminal 1 — API plus signing interface:**

```powershell
npm.cmd --prefix .\apps\api run start:testnet
```

**Terminal 2 — bot (after API startup verification succeeds):**

```powershell
npm.cmd --prefix .\apps\bot run start:testnet
```

For source execution instead of the built applications, use `dev:testnet` in place of `start:testnet` for each application. After code changes, rebuild before using start:

```powershell
npm.cmd --prefix .\apps\api run build
npm.cmd --prefix .\apps\bot run build
npm.cmd --prefix .\apps\web run build
```

Initial API startup automatically tries RPC 5 if RPC 4 has a transport/read availability failure. To explicitly prefer the verified backup for one terminal session:

```powershell
$env:QIE_TESTNET_API_RPC_URL='https://rpc5testnet.qie.digital/'
npm.cmd --prefix .\apps\api run start:testnet
```

Only official endpoints 4 and 5 are accepted. Remove this override before a later default-primary start:

```powershell
Remove-Item Env:QIE_TESTNET_API_RPC_URL -ErrorAction SilentlyContinue
```

The existing `dev:local` commands still select Hardhat and its local database/configuration; stop the Testnet processes first if returning to local mode because both API profiles use port 3000. Do not run both bot profiles simultaneously with the same Telegram token.

## Read-only checks and browser verification

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
Invoke-RestMethod http://127.0.0.1:3000/api/network
Invoke-RestMethod http://127.0.0.1:3000/api/invoice-config
Invoke-RestMethod http://127.0.0.1:3000/api/wallet/0x745DEC0F5766fe154EFDeD735FC628023BF20863/balance
Invoke-RestMethod http://127.0.0.1:3000/api/wallet/0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F/balance
```

Hard-refresh http://127.0.0.1:3000/wallet/ . QIE Wallet should be preferred when installed, with MetaMask still available. Select QIE Testnet 1983 yourself; QIE Wallet may require its Testnet visibility toggle. An already-installed wallet network may still point to a broken RPC: its RPC settings are controlled by the wallet user and were not silently edited. Use official RPC 4/5 if the wallet's built-in routing does not reach the working endpoints.

Verify chain, address, balances, contract and disabled compatibility options. Preview is read-only, but zero funds may block a funded-readiness result. Do not approve createInvoice, payInvoice or notification-authorization signing until explicitly authorized. A Telegram `/invoice` command only prepares unsigned data; no on-chain invoice exists until separately approved merchant signing and confirmation.

For Telegram commands triggered by the user, `/start`, `/help`, `/network` and `/balance` provide Testnet/QIE context without blockchain transactions. Loopback signing links work on this computer; remote Telegram users require a separately configured reachable HTTPS origin.

## Checks run

- Contracts: build and typecheck passed; **47 selected read-only/mocked safety tests passed**. Transaction-bearing local contract/payment integration tests were intentionally not run under the no-sign/no-transaction constraint.
- API: build/typecheck passed; **42 tests passed**.
- Bot: build/typecheck passed; **27 tests passed**, using mocks for Telegram replies.
- Web: build/typecheck passed; **160 tests passed**, including preferred QIE selection, MetaMask regression coverage and all compatibility paths disabled on Testnet.
- Live API read-only/unsigned-preparation smoke checks passed; persistence, deployed bytecode, both RPC balances and Hardhat preservation verified.
- All final checks passed. One initial API test fixture literal-type error was corrected before the successful rerun. Hardhat emitted an existing network.connect deprecation warning; it did not affect the checks.

No additional blockchain transaction is authorized or needed to verify configuration. Funding was subsequently completed under separate explicit approval; see [funding result](TESTNET-FUNDING.md). Remaining steps are explicit invoice/payment transaction approval and manual real-wallet signing verification.
