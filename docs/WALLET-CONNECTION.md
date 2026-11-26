# Local wallet connection and native-balance investigation

Verified 2026-11-23 with read-only calls against the existing Hardhat node and API. No reset, deployment, funding, transaction, wallet-setting change or credential change was performed.

## Connection root cause

The old interface returned immediately from initialization when `/wallet/` had no invoice fragment. This left `config` undefined. Clicking Connect still called `eth_requestAccounts`, so MetaMask could authorize the page successfully, but `checkedWallet(injected, config)` then failed before the app assigned the connected address. The generic error handler's final invoice refresh could overwrite the original error as well.

Even with a valid invoice fragment, chain/code/RPC verification happened before the address was rendered. Any such failure made a successfully authorized wallet look disconnected. There were no `accountsChanged`, `chainChanged` or `disconnect` listeners, and account selection implicitly used the first signer.

The fix separates public account authorization from signing readiness. The account is rendered as soon as authorization succeeds and remains visible if later reads fail. Config loads on the bare wallet page; missing invoice, wrong merchant, expired preparation, chain mismatch and failed contract verification have distinct explanations. Signing stays disabled until the relevant checks succeed.

## Changes

- `apps/web/src/connection.ts`: read-only connection state controller, request deadlines, safe error categories, exact native balance reads, authorized account selection, account/chain/disconnect listeners, stale-response protection and listener cleanup.
- `apps/web/src/main.ts`: independent config/invoice/wallet state, stage-specific messages, a public diagnostic panel and wallet/API balance comparison. Page load restores `eth_accounts` without prompting; only a Connect click calls `eth_requestAccounts`.
- `apps/web/src/wallet.ts`: fresh BrowserProvider instances with ethers request caching disabled, explicit authorized signer selection, and cleanup after failed verification. The original signing checks remain in place.
- The diagnostic panel never signs, sends, switches networks, adds networks, changes account balances or changes wallet settings. The existing create/pay actions remain explicit user actions and were not exercised in this investigation.

Provider events and lifecycle cleanup follow the [MetaMask provider API](https://docs.metamask.io/metamask-connect/evm/reference/provider-api/).

## Balance findings

For merchant `0x745DEC0F5766fe154EFDeD735FC628023BF20863`:

| Read | Result |
| --- | --- |
| Direct local `eth_chainId` | `31337` |
| Direct local `eth_getBalance(address, latest)` | `100000000000000000000` wei, or 100 native units |
| Existing API balance endpoint | Chain 31337, `100.0`, same wei balance |
| Existing contract at `0x5FbDB2315678afecb367f032d93F642f64180aa3` | Code present and runtime hash matches the configured compiled contract |

The actual MetaMask-injected response could not be inspected because browser access was unavailable. Therefore a stale popup display is a plausible explanation, not a proven root cause. Another cached RPC response or another local RPC instance using the same chain ID is also possible. No claim is made that the MetaMask popup itself has been repaired.

The new panel reads `eth_getBalance` directly through the injected wallet using `latest`, bypasses ethers balance caching, displays the exact connected address and actual wallet chain ID, and compares it with the existing API's balance for that same address. It never replaces a wallet-reported zero with the backend's 100 or interprets a failed read as zero. Native ETH and QIE labels do not change wei amounts on this local EVM chain.

## Tests and build

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\web run check
npm.cmd --prefix .\apps\api run check
```

Signing interface: build/typecheck passed; **24 tests passed, zero failed**. API: build/typecheck passed; **30 tests passed, zero failed**. Added tests cover successful authorization, rejected requests, wrong chain, failed RPC/API/code reads, no-invoice connection, merchant gating, exact balances, mismatch reporting, account selection, account/chain events, stale asynchronous reads, timeouts and lost account authorization. UI tests use a small DOM fixture and a mocked injected wallet; signing and settings methods are rejected by the fixtures.

The rebuilt HTML and JavaScript were checked through the running API: the wallet diagnostic panel and account/chain event handlers are present in the served files. Browser visual QA and a real MetaMask popup read remain unverified because the browser access host was unavailable. Contract transaction tests were deliberately not run because this investigation prohibits transactions.

## Verify in the browser without sending a transaction

1. Keep the existing Hardhat and API processes running. No redeployment or reset is needed. Open `http://127.0.0.1:3000/wallet/` in the same browser/profile that has MetaMask and press **Ctrl+Shift+R** to load the rebuilt bundle.
2. Click **Connect wallet** and approve the account connection if prompted. The address should appear even on this bare page. If more than one account is authorized, use the page's **Authorized account** dropdown to select the merchant. This only selects the app's signer and read address; it does not change wallet credentials or network settings.
3. Check **Connected address** equals the merchant address above and **Wallet chain ID** is `31337`. Click **Refresh wallet diagnostics**. This performs only reads.
4. Compare **Wallet RPC balance** and **API RPC balance**. Both should show `100.0` / `100000000000000000000` wei if they see the same current local state. If both report 100 but MetaMask's popup still shows zero, the mismatch is in the popup's display/cache. If the injected wallet reports zero while the API reports 100, the panel flags the difference; the RPC/cache path still needs investigation. Keep the two values distinct and do not reset the chain or send a transaction to force an update.
5. Open the existing complete `/wallet/#0x...` invoice link. On a bare `/wallet/` page, disabled creation is expected because no invoice is selected. With a valid, unexpired prepared invoice, the merchant account, chain 31337 and matching contract code, **Merchant: create invoice** should become enabled. Verify the button state only; do not click it or approve a transaction for this check.
6. If a read fails or authorization is rejected, check the explicit diagnostic message. The account remains displayed after a later read failure; signing remains disabled. Existing account/chain changes update the panel automatically without initiating authorization, signatures or transactions.

No wallet keys, raw provider error objects, signed transactions or sensitive configuration are printed by these diagnostics.
