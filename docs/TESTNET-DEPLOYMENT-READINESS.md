# QIE Testnet deployment readiness — 24 November 2026

Historical preflight report. The deployment was subsequently explicitly authorized, completed and independently verified: [actual deployment report](TESTNET-DEPLOYMENT.md). Do not rerun the historical deployment commands below. The API and bot remain unchanged; authorization is restored to false.

## Configuration

- Primary: https://rpc4testnet.qie.digital/
- Backup: https://rpc5testnet.qie.digital/
- Required chain: 1983 (0x7bf).
- Contracts `.env` RPC fields were updated in place, with private-key and deployment-authorization values compared before/after and preserved. `CONFIRM_QIE_TESTNET_DEPLOYMENT` remains false.
- Contract preflight/diagnostic/deployment scripts now verify primary before key access and select backup only if initial transport verification fails. A wrong-chain response stops immediately. Once chosen, the provider is pinned: there is no automatic submission/confirmation failover or broadcast retry.
- API Testnet default is RPC 4; its running local configuration was not activated or changed. The wallet's explicit Testnet add-network request now lists RPC 4 then RPC 5. Existing wallet network settings are not changed automatically.
- API backup operation is an explicit RPC URL change/restart (see below), not automatic runtime failover. No unsupported backup environment variable was added to the API.

The official network list includes both endpoints: https://docs.qie.digital/getting-started-with-qie-blockchain/4.-access-mainnet-or-testnet . Endpoints 1/2/3/6 were reported offline by the user; this pass verified 4 and 5 rather than probing the known failing endpoints again.

## Actual read-only findings

Audit snapshot: 2026-11-24 10:26:50 UTC (11:26:50 Lagos).

| Check | RPC 4 | RPC 5 |
| --- | --- | --- |
| Chain ID | 1983 | 1983 |
| Initial latest block | 9943552 | 9943552 |
| Subsequent latest block | 9943555 | 9943555 |
| Progression | +3 blocks | +3 blocks |
| Confirmed balance | 2 QIE | 2 QIE |
| Pending balance | 2 QIE | 2 QIE |
| Confirmed nonce | 0 | 0 |
| Pending nonce | 0 | 0 |
| Gas price | 7 wei/gas | 7 wei/gas |
| Suggested priority fee | 0 wei/gas | 0 wei/gas |
| Anchor base fee | 7 wei/gas | 7 wei/gas |
| Anchor block gas limit | 4294967295 | 4294967295 |

Genesis hashes match: `0x24c52787b369eff58e08c7c2109b8d3171131dc35c5b92d32a754ea479cd3c8c`.
Anchor block 9943552 hashes match: `0x930853ae062d15e85675c63e832c405b5f30aac559e075d73ffbf0704cb7c33c`.

Deployment wallet, derived locally from the configured key by preflight: `0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72`.
Both confirmed and pending nonces are zero. The predicted direct CREATE address for nonce zero is `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`; both RPCs return no code there. This is **predicted, not deployed**. It must not be treated as a verified deployment or configured as one before a successful receipt and code verification.

Only `apps/contracts/deployments/local.json` exists: chain 31337, contract `0x5FbDB2315678afecb367f032d93F642f64180aa3`, start block 1. No Testnet deployment record exists. Combined with nonce zero and absent predicted-address code, there is no evidence of an earlier completed direct deployment by this wallet; neither node reports a pending outgoing transaction from it.

## Preflight and exact-envelope diagnostic

The normal read-only preflight passed independently against RPC 4 and RPC 5. The deployment diagnostic also passed against RPC 4 without constructing deployment actions.

- Compiled contract: QIEInvoicePayments; Solidity 0.8.38, optimizer 200 runs, Paris EVM target.
- Constructor: no arguments; native value zero.
- Compiled deployed runtime hash: `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.
- Explicit envelope: chain 1983, nonce 0, EIP-1559 type 2.
- Estimated creation gas: **540290**.
- Gas limit with 20% buffer: **648348**.
- Maximum fee per gas: **14 wei/gas**, or **0.000000014 gwei**.
- Estimated cost at that fee cap: **7564060 wei = 0.000000000007564060 QIE**.
- Buffered maximum at that cap: **9076872 wei = 0.000000000009076872 QIE**.
- Balance: **2 QIE**. Sufficient: **YES**.

These are unusually small but consistent raw RPC fee readings from both endpoints, not gwei interpreted as wei. Actual fees can change; the deploy script reruns readiness and performs final chain/authorization/balance checks. Read-only success does not prove the RPC will accept a signed transaction or that confirmation will succeed. There was no submission test.

## Validation performed

- Contracts build: passed (no Solidity changes); typecheck: passed.
- Selected preflight, chain guard, readiness and RPC-selection tests: **47 passed**. These use mocks or read-only estimation; payment/deployment integration tests that create contracts or send transactions were not run for this task.
- API: typecheck, **33 tests**, build passed.
- Web: typecheck, **157 tests**, build passed, including the RPC-list-specific test.
- Backup preflight: passed using a temporary process-only RPC 5 override; persisted primary remains RPC 4.
- Network/OS calls initially blocked by the sandbox were rerun with approval outside it. Tests and preflight then passed.

Repeat read-only checks from the repository root:

```powershell
Push-Location .\apps\contracts
try {
    npm.cmd run preflight:testnet
    npm.cmd run diagnose:testnet
    node .\node_modules\hardhat\dist\src\cli.js run .\scripts\audit-testnet.ts
} finally { Pop-Location }
```

The audit script has a closed read-method allowlist and samples progression without signing or sending. It reads only public deployment-record fields. Preflight requires deployment authorization to stay false.

## Exact deployment command — ONLY AFTER EXPLICIT APPROVAL

The normal command is:

```powershell
npm.cmd --prefix .\apps\contracts run deploy:testnet
```

It is currently blocked by the preserved false authorization setting. After approval, this PowerShell block enables authorization only for the invocation and restores the process flag to false; the `.env` authorization stays false:

```powershell
Push-Location .\apps\contracts
try {
    $env:CONFIRM_QIE_TESTNET_DEPLOYMENT='true'
    $env:QIE_TESTNET_DIAGNOSTIC='false'
    npm.cmd run deploy:testnet
    if ($LASTEXITCODE -ne 0) { throw 'Deployment stopped. Inspect the reported stage and any public transaction hash before retrying.' }
} finally {
    $env:CONFIRM_QIE_TESTNET_DEPLOYMENT='false'
    Remove-Item Env:QIE_TESTNET_DIAGNOSTIC -ErrorAction SilentlyContinue
    Pop-Location
}
```

Do not run it before approval. Rerun the read-only preflight and nonce/history checks first. If a transaction hash is printed and confirmation fails, inspect that hash and nonce before doing anything else; never blindly rerun. Endpoint selection is pinned and no submission retry is implemented.

After a successful approved deployment, capture the public transaction hash and contract address. Retrieve the receipt through both RPCs; require status 1, matching contract address, canonical block hash, the correct sender/creation transaction and matching compiled runtime bytecode hash. Save a public `apps/contracts/deployments/testnet.json` record containing chainId 1983, contractAddress, startBlock, transactionHash and verified blockHash. The existing deploy entry point prints hash/address but does not automatically persist this record. Do not fabricate a record now.

## API and signing interface — AFTER VERIFIED DEPLOYMENT

Do not use `dev:local` for Testnet: it deliberately forces Hardhat and reads local.json. Do not overwrite existing keys/tokens or copy example files over real credentials.

Build the apps if needed:

```powershell
npm.cmd --prefix .\apps\api run build
npm.cmd --prefix .\apps\web run build
npm.cmd --prefix .\apps\bot run build
```

Stop only the existing API process in its own terminal when ready to switch. In a fresh PowerShell terminal at the repository root, replace the two public placeholders with verified receipt values:

```powershell
Push-Location .\apps\api
$env:CHAIN_ID='1983'
$env:QIE_RPC_URL='https://rpc4testnet.qie.digital/'
$env:RPC_TIMEOUT_MS='10000'
$env:CONTRACT_ADDRESS='<VERIFIED_TESTNET_CONTRACT_ADDRESS>'
$env:CONTRACT_START_BLOCK='<VERIFIED_RECEIPT_BLOCK_NUMBER_IN_DECIMAL>'
$env:INVOICE_CONFIRMATIONS='2'
$env:INVOICE_DB_PATH='./data/invoices-testnet.sqlite'
$env:HOST='127.0.0.1'
$env:PORT='3000'
$env:WEB_ORIGIN='http://127.0.0.1:3000'
node --env-file=.env.local .\dist\server.js
```

This loads existing paired local bot/API credentials without printing or rewriting them. Explicit process settings override the local environment file. Use a separate Testnet invoice database so local preparations and locks do not become Testnet invoices. If `.env.local` is absent, use the existing credential file appropriate to this checkout without copying or exposing its values.

If RPC 4 later becomes unavailable, stop/restart only the API process in that terminal with:

```powershell
$env:QIE_RPC_URL='https://rpc5testnet.qie.digital/'
node --env-file=.env.local .\dist\server.js
```

This is an explicit read-provider switch, not a transaction retry. Verify `/api/network` and `/api/invoice-config` show chain 1983 and the verified contract address. Check a contract read before enabling invoice use.

The API serves the rebuilt signing interface at http://127.0.0.1:3000/wallet/ . Hard-refresh it. There is no separate web server or deployment key configuration. Select QIE Wallet or MetaMask; explicitly select chain 1983. Enable the Testnet visibility toggle in QIE Wallet if needed. Existing wallet network entries may retain a broken RPC: the app's add-network list does not automatically update a network already installed in a wallet. Any wallet-side RPC change should use official RPC 4 (backup 5) and remains a separate user-controlled action. Experimental Hardhat compatibility remains unavailable on Testnet.

## Bot — AFTER VERIFIED API CONFIGURATION

Keep the existing Telegram and paired API authentication credentials. Stop the existing bot process before starting another polling instance. In a fresh PowerShell terminal at the repository root:

```powershell
Push-Location .\apps\bot
$env:API_BASE_URL='http://127.0.0.1:3000'
$env:API_TIMEOUT_MS='25000'
node --env-file=.env.local .\dist\main.js
```

The bot uses the API's chain/contract configuration; it never needs the deployment private key. These start commands are prepared instructions only: the API and bot were not switched or started by this task. Starting the bot later enables normal Telegram polling/notifications. Loopback signing links support the same-computer demo; remote users need a separately configured reachable HTTPS signing origin.
