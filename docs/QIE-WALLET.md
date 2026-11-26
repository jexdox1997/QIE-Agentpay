# Native QIE Wallet support

Implemented and checked on 2026-11-23. The signing page now presents **Connect QIE Wallet** as the primary choice and **Connect MetaMask** as an alternative. No transaction was broadcast during implementation or verification.

Update 2026-11-24: the user has manually confirmed custom Hardhat 31337 and wallet reads on their installed extension. Gas-estimation compatibility is a separate issue; see [QIE estimation diagnostics and guarded backend fallback](QIE-ESTIMATION.md). The original verification limitations below describe the earlier implementation checkpoint.

## Official API and scope

The [official website integration guide](https://docs.qie.digital/qie-wallet-integration-guide-for-websites) specifies EIP-1193, EIP-6963 identity `me.qiewallet`, and `window.qie`. It warns that QIE also sets `isMetaMask`; identification must not rely on that flag. Site disconnection arrives as an empty account event. Testnet 1983 requires a user-enabled wallet toggle; error 4902 can mean it is hidden, and adding the chain does not reveal it. The integration scope is EVM accounts.

The guide does **not explicitly guarantee browser-extension support for Hardhat 31337 or its HTTP loopback RPC**. The older official [network-adding announcement](https://www.qiewallet.me/blog/crypto-swap-and-adding-network-features-on-qie-wallet) concerns Android; it is not proof of browser-extension Hardhat compatibility. Our conclusion is **unverified**, not definitively unsupported. No installed-extension custom-network test or real signing test was completed because the browser access host was unavailable.

## Provider selection and transaction safety

- `src/providers.ts` listens for wallet announcements and retains the actual provider objects. QIE and MetaMask are resolved separately by `me.qiewallet` and `io.metamask`. QIE's own global is the fallback. Anonymous `window.ethereum` providers are not branded as either wallet, and there is no `isMetaMask` shortcut. Older MetaMask versions that do not announce an identity are deliberately not auto-selected.
- Selecting a different wallet disposes the old session and clears account/chain, balance, contract-readiness and transaction-preview state. Late responses and events from the discarded provider cannot restore signing authority. Choosing a missing wallet clears the selection rather than silently retaining the other wallet.
- The selected provider supplies account access, account selection, chain reads, bytecode/state validation, balance and fee simulation, and the ethers signer for invoice creation, payment and notification consent. No request is redirected to a wallet just because it owns `window.ethereum`.
- Page load restores authorized accounts with reads only. Permission, network-management and signature requests require their respective explicit buttons. Rejected requests produce safe messages without printing raw provider errors. The app never handles recovery phrases or private keys.
- Existing merchant authorization, zero-value `createInvoice`, exact-value `payInvoice`, pending locks, fee validation and backend receipt/event confirmation remain in force. An authorized account is not proof the wallet is unlocked; a later approval can still be rejected.

## Network capability handling

| Situation | Behavior |
| --- | --- |
| Selected provider already reports the configured chain | No network-management request; continue the existing RPC/contract checks |
| QIE selected while backend expects Hardhat 31337 | Show an unverified-support warning; do not switch automatically |
| User clicks **Request configured network (may switch/add)** | Try switch; for unknown local chain, request addition of the fixed 127.0.0.1:8545 network, then verify the returned chain by reading it again |
| Extension rejects custom-chain setup or exposes no method | Show the limitation; keep signing disabled on a mismatched chain; offer MetaMask as an explicit alternative |
| User rejects a network request | Report rejection without declaring the network unsupported |
| QIE Testnet switch returns 4902 | Explain the wallet toggle; do not attempt an add-chain workaround |
| Method returns success but selected chain did not change | Fail closed; support has not been established |
| Mainnet target requested | Refuse; only 31337 and 1983 are allowed |

Network management is optional and may display wallet approval dialogs. The agent did not invoke it against a real extension or change any wallet settings. A 31337 response establishes only that the selected provider exposes that chain; RPC compatibility, contract checks and actual signing remain separate checks.

Testnet paths are implemented for configuration 1983, but an operational RPC and a verified contract deployment on **that chain** are still required for invoices. A local 31337 contract address must not be treated as a Testnet deployment. This work did not resolve the prior Testnet connectivity/deployment blocker or attempt a public deployment.

## Automated verification

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\web run check
```

Result: **66 tests passed, zero failed; typecheck and browser bundle build passed**. Tests use mocked extensions and RPCs. They do not open a real wallet, change a real network or send a transaction.

Coverage includes both extensions installed, QIE claiming the compatibility flag and the Ethereum global, dedicated-global fallback, missing and late providers, rejected access, selected-provider UI routing, stale listener cleanup, empty-account disconnection, wrong chains, hidden Testnet handling, unsupported/ignored network operations and read-only create/pay request construction for both wallets on mocked 31337 and 1983. Existing balance, fee-preview, exact serialization and no-submission tests also pass.

Real extension popups and transaction confirmation remain manually unverified. Automated create/pay tests verify the selected ethers signer and unsigned calldata/value without invoking transaction submission. Transaction-bearing Hardhat integration tests were deliberately not run under the no-broadcast constraint.

## Manual verification without broadcasting

1. Keep the existing local Hardhat and API running. The rebuilt static bundle is served at `http://127.0.0.1:3000/wallet/`. Use a browser profile with the extensions enabled and hard-refresh with **Ctrl+Shift+R**. No deployment or reset is needed.
2. Confirm separate detection text and **Selected provider**. On page load there should be no connection or signing popup. If an extension injects late, use **Refresh wallet detection**. Missing QIE has a store link; the page does not install it automatically.
3. With both extensions installed, click **Connect QIE Wallet**. Only QIE should ask for account access. Reject once and confirm the safe message; retry if desired. Verify the selected-wallet label and authorized account dropdown. Do not enter or transfer credentials between wallets.
4. Click **Connect MetaMask** and verify that MetaMask is selected, its own account data appears, and old QIE account/network events do not overwrite it. Repeat in the other direction. If the requested extension is missing, no alternative wallet should be substituted and signing stays disabled.
5. For the local demo, inspect the actual QIE chain ID. If it is not 31337, local actions must remain disabled. Optionally use the explicitly labeled network request button to test your extension's custom-chain support; approve/reject those network dialogs yourself. A successful read of 31337 plus matching code permits further read-only previews. If unsupported, choose MetaMask for local work. Do not conclude from mock tests that your installed QIE version supports Hardhat.
6. Use an existing unexpired invoice matching the selected merchant account and click the read-only transaction preview. Confirm sender, contract, zero creation value or exact payment value, chain and fees. Account/network changes must invalidate prior readiness. Removing site access in QIE should clear the page's account via its empty-account event.
7. For future Testnet validation, use a separately configured backend with chain 1983, a working Testnet RPC and a verified Testnet contract. The user must enable the wallet's Testnet visibility if needed. Never point a local invoice at a different chain. This step is blocked until the required Testnet infrastructure exists.
8. Do not approve transaction prompts during this verification. Creation and payment popup routing, if inspected, must be cancelled/rejected; no end-to-end broadcast is claimed. There is no need to move keys, reset Hardhat, deploy, or send a dummy transaction.

No Solidity payment logic, deployment authorization, credentials or backend configuration was modified for this wallet-selection change. No public-network deployment or GitHub push occurred.
