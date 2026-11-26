# QIE Wallet gas-estimation compatibility and guarded fallback

Verified 2026-11-24. The user has manually confirmed QIE Wallet discovery, custom Hardhat chain 31337, correct merchant, matching 100-unit balances and matching contract code. The remaining reported failure is wallet-provider gas estimation while the backend RPC estimates the same invoice successfully. No transaction was broadcast for this work.

## Findings and limits

The existing outgoing request uses normalized hex quantities and standard transaction fields. There is no evidence of a conflicting gasPrice/EIP-1559 pair, incorrect creation value, wrong sender or wrong contract. The [official guide](https://docs.qie.digital/qie-wallet-integration-guide-for-websites) describes an EIP-1193 provider and forwarding of ordinary read RPC methods; it does not document a special gas-estimation format or establish that this installed version supports every estimate request on custom networks.

The failure is therefore localized to the wallet-facing estimation path for the tested request. **Method availability versus parameter incompatibility is not yet conclusively identified.** The previous generic error hid this distinction. New diagnostics inspect wrapped error codes/messages only to choose fixed safe categories; arbitrary upstream text, payloads and credentials are never printed.

No actual QIE extension approval or transaction submission was performed. The user's successful custom-chain test is not extrapolated to every wallet version or to transaction serialization. An eventual wallet approval can still fail internally even if the application has a valid backend gas estimate; the application cannot override that decision.

## Estimation paths

1. **Wallet full envelope.** The default remains the selected provider's complete fee-bearing estimate. MetaMask follows this existing path unchanged.
2. **QIE minimal compatibility probe.** Only after an eligible QIE estimate error, the app tries a read-only `{from,to,data,value}` estimate, omitting chain/type/fee/gas fields from that estimate call only. It does not remove these fields from the final unsigned transaction. If the minimal request works, the UI labels the format and requires a matching full backend simulation plus independent wallet checks. This identifies a full-envelope compatibility difference without claiming which individual field caused it.
3. **Explicit backend fallback.** If both QIE estimate forms fail with unavailable-method, parameter or generic RPC errors, a successful backend quote is still **not used by default**. The user must enable **Allow validated backend estimation if QIE Wallet cannot estimate gas**, then preview again. The resulting status explicitly says **BACKEND FALLBACK** and does not claim a successful wallet gas estimate.

Reverts, insufficient-funds responses, user rejection, disconnected RPCs, timeouts, invalid quantities and other validation failures do not qualify for fallback. A generic eligible error is described as unavailable estimation, not proof that the method is unsupported. Switching accounts, networks or wallets invalidates the quote and resets fallback consent.

## Independent fallback validation

A backend response is treated as untrusted input. Before accepting it, the browser:

- Rechecks the selected wallet's chain and authorized account, pins runtime bytecode, reads invoice status/details and reconstructs ABI calldata itself. Merchant creation and exact-value customer payment checks remain mandatory.
- Matches sender, recipient, calldata, value and chain; rejects extra transaction fields, conflicting fee fields and missing/invalid quantities.
- Recomputes the 20% gas buffer, gas/fee totals, required balance and sufficiency flag. The final backend envelope must have been re-estimated successfully within that limit.
- Requires current validation metadata, a quote no older than 60 seconds (with bounded clock skew), a matching canonical wallet-reported block hash/header and at most two blocks of head advancement.
- Independently verifies block gas limits and fee caps/tip, plus wallet latest and pending balances matching the backend response. Unused legacy fee metadata does not replace EIP-1559 validation.
- Executes the actual create/pay action through a bounded-gas wallet `eth_call` with the exact sender, contract, calldata and value. This is a hypothetical execution; writes are not persisted. A revert, unsupported call or any unexpected result blocks fallback.
- Rechecks account and chain after validation. Every later explicit Create/Pay click obtains and validates a fresh quote before its normal wallet approval request.

The backend response now includes `finalGasEstimate`, `blockHash`, `blockGasLimit` and `estimatedAt`. Older API processes missing these fields fail closed with a restart instruction. The backend never signs, and successful fallback does not grant permission to send anything automatically.

## Implementation and tests

Files changed include the shared API fee estimator, browser transaction adapter, independent backend-quote validator, preview/consent UI and regression tests. Solidity payment logic, deployment opt-in and wallet credentials were not changed.

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\web run check
npm.cmd --prefix .\apps\api run check
```

Results: **109 web tests and 31 API tests passed, zero failed; both typechecks and builds passed.** Tests cover minimal-format compatibility, unavailable and generic wallet errors, MetaMask isolation, wrapped reverts/funds errors, explicit UI opt-in, missing metadata, stale/different blocks, incorrect balances, tampered intent/gas/fees/totals, unauthorized accounts, wrong bytecode/chain and failed independent execution. Fixtures reject signing/broadcast methods.

A live read-only check used an existing unexpired local preparation and the real Hardhat node. A development wallet bridge deliberately returned method-unavailable for estimation and otherwise exposed only reads; it is **not the actual QIE extension**. The independently validated fallback produced 148,396 gas, limit 178,076, maximum buffered fee 0.000489709 native units, balance 100 and sufficient funds. The wallet-side action `eth_call` passed and the block number was unchanged. The running API served the new consent control. This verifies the validation mechanism without claiming that the extension's exact failure has been reproduced or repaired internally.

## Manual verification without broadcasting

1. Keep Hardhat and the deployed contract unchanged. Stop and restart **only the API** so it returns the new validation metadata:

   ```powershell
   npm.cmd --prefix .\apps\api run dev:local
   ```

2. Hard-refresh the existing full invoice link with **Ctrl+Shift+R**, select **QIE Wallet**, choose the merchant, and verify chain 31337, matching code and the two 100-unit balance reads.
3. Click **Preview transaction and fees (read only)** with fallback unchecked. Review full/minimal attempt messages. If the minimal request works, expect **WALLET COMPATIBLE MINIMAL** after matching full-envelope validation.
4. If both wallet estimate forms fail while the API quote succeeds, expect **NOT selected** for the backend quote. Enable the explicit fallback checkbox and preview again. A successful result must prominently say **BACKEND FALLBACK**, retain the wallet error/probe details, show the validated unsigned request and state that wallet approval is still required.
5. Inspect exact from/to/data/chain, zero createInvoice value, buffered gas, nonconflicting fee fields and balance arithmetic. The reported numbers are recalculated, not hardcoded.
6. If independent validation fails, the preview must stop. Do not work around stale metadata, wrong-chain/account/code, a balance mismatch or an execution error. Copy only the safe stage/category and full/minimal result for further investigation.
7. Verification requires no Create/Pay click. Do not approve transaction prompts. Actual QIE signing/broadcast compatibility remains a separate manual check outside this no-broadcast task.

Limitations: the app still trusts configured RPC responses, backend fallback trades wallet gas estimation for full backend simulation plus independent wallet execution checks, and it cannot repair a wallet's internal confirmation implementation. Testnet connectivity and public deployment were not exercised. No Hardhat reset, redeployment, credential change, transaction broadcast or GitHub push occurred.
