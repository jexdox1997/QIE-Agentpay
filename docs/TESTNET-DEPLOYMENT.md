# QIE Testnet deployment completed — 24 November 2026

Historical deployment report: only the contract deployment was performed in that task. The applications were subsequently configured and activated for read-only Testnet testing: [current Testnet setup](TESTNET-END-TO-END.md). Do not rerun the deployment command: the authorized contract is already deployed.

## Verified result

- Network: QIE Testnet, chain 1983.
- Contract: QIEInvoicePayments.
- Contract address: `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`.
- Transaction: `0x3ea800f826c7e13b7c4fa340f9a5dd86f89a11f24dae47a45d8c48428e0ecb12`.
- Deployer: `0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72`.
- Nonce: 0; confirmed and pending wallet nonce after deployment: 1.
- Receipt status: 1 (successful).
- Deployment block / API start block: **9943672**.
- Block hash: `0x56ff6a28d36f43bfc98ed9899d809a2e87036d22578616897e5a5a5574ef6316`.
- Gas used: **540290**; submitted gas limit: **648348**.
- Effective gas price: **7 wei/gas**.
- Actual fee: **3782030 wei = 0.000000000003782030 QIE**.
- Remaining wallet balance: **1999999999996217970 wei = 1.999999999996217970 QIE** on both endpoints, latest and pending.
- Runtime bytecode hash: `0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08`.
- Creation bytecode hash: `0x350788910ccbb2fa9c6719e2033b9455a350b1ac51d644990859524dbcb3599e`.

Verified through RPC 4 and RPC 5 at 2026-11-24 10:35:35 UTC. The receipt had 4 confirmations on RPC 4 and 5 on RPC 5 at their respective read times. Both endpoints independently confirmed chain, exact transaction hash/sender/nonce/zero value, null recipient, exact compiled creation bytecode, successful receipt, canonical inclusion block, computed CREATE address, matching runtime bytecode at the deployment block and latest block, balances and nonces.

The verified public record is saved at `apps/contracts/deployments/testnet.json`. It contains the verified public metadata and each endpoint's evidence; no key or signed transaction is included. Deployment records remain ignored by Git.

## Execution and authorization

The two-endpoint read-only audit was repeated and showed nonce 0, balance 2 QIE, matching advancing blocks and no existing nonce-0 contract. The configured key was checked locally against the explicitly authorized deployer without printing it. Immediately before deployment, `preflight:testnet` passed with 540290 estimated gas, 648348 buffered gas, a 14 wei/gas fee cap and sufficient funds.

The existing `deploy:testnet` script then reran its exact-envelope readiness checks and submitted through RPC 4. RPC 5 remained the backup; no retry or second deployment was attempted. Only one Testnet creation transaction was broadcast. Receipt confirmation succeeded.

Authorization was true only in the temporary invocation environment. A `finally` block restored the process setting to false and verified the persistent `.env` setting remained false. The private key and persistent credentials were not modified. No Mainnet request, Hardhat reset, application startup, Telegram message or GitHub push was performed.

A reusable independent verifier was added and syntax-checked. It uses an on-chain read allowlist and writes a deployment record only after both endpoints pass all checks. Repeat verification, without deploying:

```powershell
Push-Location .\apps\contracts
try {
    node .\scripts\verify-testnet.mjs 0x3ea800f826c7e13b7c4fa340f9a5dd86f89a11f24dae47a45d8c48428e0ecb12
} finally { Pop-Location }
```

The deployment task's validation was the fresh preflight, confirmed live deployment and independent two-RPC verification; unrelated application tests were not rerun.

## Prepared API configuration — not executed

The existing Hardhat API launcher `dev:local` must not be used for Testnet: it forcibly selects chain 31337. Preserve Hardhat and its database. When separately authorized to switch applications, stop only the existing API process in its own terminal and run the following from the repository root in a fresh PowerShell terminal:

```powershell
npm.cmd --prefix .\apps\api run build
npm.cmd --prefix .\apps\web run build
Push-Location .\apps\api
$env:CHAIN_ID='1983'
$env:QIE_RPC_URL='https://rpc4testnet.qie.digital/'
$env:RPC_TIMEOUT_MS='10000'
$env:CONTRACT_ADDRESS='0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4'
$env:CONTRACT_START_BLOCK='9943672'
$env:INVOICE_CONFIRMATIONS='2'
$env:INVOICE_DB_PATH='./data/invoices-testnet.sqlite'
$env:HOST='127.0.0.1'
$env:PORT='3000'
$env:WEB_ORIGIN='http://127.0.0.1:3000'
node --env-file=.env.local .\dist\server.js
```

The existing ignored `.env.local` supplies the paired bot/API credentials; explicit process settings override its local-chain defaults. It is not rewritten or printed. If that file is absent, use the existing credential file for this checkout instead, preserving the credentials. No deployment key belongs in API configuration. A separate Testnet SQLite database prevents mixing local and Testnet invoice histories.

Check from another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
Invoke-RestMethod http://127.0.0.1:3000/api/network
Invoke-RestMethod http://127.0.0.1:3000/api/invoice-config
Invoke-RestMethod http://127.0.0.1:3000/api/wallet/0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72/balance
```

Expect chain 1983, the deployed contract address, the compiled runtime hash and `experimentalLocalCompatibility: false`. Invoice operations verify contract bytecode and on-chain state. API runtime RPC failover is explicit: if RPC 4 is unavailable, stop only the API and restart with `$env:QIE_RPC_URL='https://rpc5testnet.qie.digital/'`. This is not permission to retry a submitted transaction.

## Prepared Telegram bot configuration — not executed

Preserve the existing Telegram token and the same paired BOT_API_TOKEN used by the API. Stop the existing bot polling process before starting another instance. In a new PowerShell terminal at the repository root:

```powershell
npm.cmd --prefix .\apps\bot run build
Push-Location .\apps\bot
$env:API_BASE_URL='http://127.0.0.1:3000'
$env:API_TIMEOUT_MS='25000'
node --env-file=.env.local .\dist\main.js
```

The bot uses the API's deployed contract and chain configuration and never needs a wallet private key. Starting it later enables normal Telegram polling/notifications; this task did not start it or send messages.

## Prepared signing-interface verification — not executed

The rebuilt web interface is served by the API at http://127.0.0.1:3000/wallet/ ; there is no separate web server. Hard-refresh it after the authorized application switch. Select QIE Wallet or MetaMask and explicitly select QIE Testnet chain 1983. QIE Wallet may require its Testnet visibility toggle. Its account, chain, balances and deployed bytecode must pass the normal checks. Hardhat compatibility is unavailable on this public network.

An existing wallet network entry may still use a broken RPC. Network settings remain under the user's control: if needed, use official RPC 4 with RPC 5 as backup. The app does not silently modify an existing wallet network. Connecting/reading does not create or pay invoices; merchant signing and customer payment are separate wallet-approved transactions and were not authorized or performed in this deployment task.

Loopback invoice links support a same-computer demo. Remote Telegram users require a separately configured reachable HTTPS signing origin; that hosting/configuration is not part of this deployment authorization.
