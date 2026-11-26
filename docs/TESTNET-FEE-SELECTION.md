# QIE Testnet fee selection — 25 November 2026

## Confirmed defect

The estimator already accepts a valid `eth_maxPriorityFeePerGas` result of `0x0`; there is no truthiness rejection of that direct response. The failure is the fallback condition: if the priority-fee request fails through the selected wallet, the code previously required `gasPrice > baseFee`. QIE Testnet currently reports `gasPrice == baseFee == 7 wei/gas`, making the inferred tip exactly zero. The old `<=` check incorrectly rejected that case.

The user-reported error establishes that the priority-fee read or validation failed in the wallet path. The installed MetaMask provider could not be inspected directly because browser automation was unavailable. Its exact error code/result is therefore not claimed as confirmed. A new selected-provider diagnostic panel captures this evidence safely during manual retesting.

## Fresh RPC evidence

Both https://rpc4testnet.qie.digital/ and https://rpc5testnet.qie.digital/ independently returned:

| Read | Result |
| --- | --- |
| eth_chainId | 0x7bf (1983) |
| Latest block baseFeePerGas | 0x7 (7 wei/gas) |
| eth_gasPrice | 0x7 (7 wei/gas) |
| eth_maxPriorityFeePerGas | 0x0 (0 wei/gas) |
| eth_feeHistory base fees | Five entries of 0x7 |
| eth_feeHistory rewards | Four entries of [0x0] |

The previously mined merchant-funding transaction `0x886a29de9ec6321b1b79fb9b0e4768841490c3f20a8b3a1c0119f21f4deccc50` was reread through both RPCs. It is type 2, has zero priority fee and a successful receipt. This directly confirms zero-tip EIP-1559 inclusion on this network; the [EIP-1559 specification](https://eips.ethereum.org/EIPS/eip-1559) also permits a zero tip.

Legacy type-0 gasPrice envelopes were accepted by both endpoints for read-only gas estimation and eth_call. No new legacy transaction was submitted, so new legacy inclusion is not claimed. The fix keeps EIP-1559 and does not switch formats or introduce conflicting fee fields.

## Narrow fix and protections

Only on chain 1983, when the latest base fee is positive and a valid gas-price quote equals that base fee, an unsupported or generic-unavailable priority RPC may infer `priorityFee = gasPrice - baseFee = 0`. The maximum fee remains `2 * baseFee + priorityFee` (currently 14 wei/gas), not a hardcoded fee and not an invented minimum gwei tip. The preview displays an explicit warning when this derivation is used.

Malformed priority responses (including numeric 0 instead of an RPC quantity), rejected requests, disconnections, timeouts, revert evidence, missing/under-base gas prices and zero base/gas equality do not qualify for this equality exception. The Hardhat equality case is unchanged. Direct valid zero-tip results remain supported even if gas-price discovery fails.

Existing chain/account/merchant authorization, exact calldata/value, deployed bytecode, latest/pending balance, block gas limit, full and complete-envelope gas simulations, fee conflict checks and explicit wallet approval remain in place. No gas estimate is replaced by a backend quote. Experimental Hardhat compatibility stays disabled on Testnet.

## Diagnostics

Expand **Selected wallet fee RPC diagnostics** and click **Inspect wallet fee RPCs (read only)**. It reads the selected provider directly: chain, latest base fee, gas price, priority fee and fee history, then rechecks chain. The panel preserves zero values, labels fee quantities in wei/gas and displays sanitized nested error codes/recognized fragments. Unknown messages, arbitrary error fields, URLs and credentials are withheld. It makes no account-authorization, estimation, signing or submission request and clears when the wallet changes or disconnects.

The existing API estimate panel remains the backend comparison. Direct RPC 4/5 measurements above supply the independently verified network evidence. The new panel is deliberately not a browser-to-backend raw RPC proxy.

## Actual validation

- Web: typecheck, **189 tests**, build passed.
- API: typecheck, **42 tests**, build passed.
- Regression coverage: direct zero priority; gas prices below/equal to base; unavailable priority/history/gas-price methods; malformed fees; rejection/revert/network/timeout errors; chain scope; genuine invoice simulation reverts; matching MetaMask UI preview with compatibility controls still disabled; sanitized read-only diagnostics and chain changes.
- An initial diagnostic UI test exposed an unawaited test click; the new click handler was made consistently asynchronous and the final full check passed.
- Both live Testnet endpoints passed the actual unsigned preview code through a controlled bridge that deliberately rejects the priority method with -32601. This bridge is **not the actual MetaMask extension**. Contract runtime verification and wallet-side reads/simulations used the real RPC state; no private key, eth_requestAccounts, signature or broadcast was used.
- For the synthetic unregistered 0.001 QIE invoice used in those read-only simulations: full gas estimate 148332; gas limit 177999; base fee 7; priority 0; cap 14; merchant balance 0.01 QIE; sufficient funds true. Both full type-2 eth_call simulations returned 0x, and both legacy simulations succeeded. Calldata differences cause estimates to vary between invoices; these are not fixed gas constants.
- No invoice was stored or created on-chain during live verification. No funds, deployments or other blockchain transactions were sent. No contract, RPC configuration or credentials were changed and nothing was pushed to GitHub.

## Exact retest steps

The web bundle is already rebuilt. The current backend already succeeds with the direct zero-priority RPC response. **No API restart is required for the browser fix**, and the bot does not need restarting.

1. Hard-refresh the existing invoice URL with Ctrl+F5 and explicitly select **Connect MetaMask**. Keep its working QIE Testnet RPC 5 configuration unchanged.
2. Confirm chain 1983, the merchant address, 0.01 QIE balance and deployed bytecode checks. Use an unexpired 0.001 QIE preparation; an expired preparation must not be submitted.
3. Inspect the selected wallet fee RPCs. A direct `0x0` priority result is valid. If the method is unavailable, check its sanitized error and that gas price/base fee are both 7 wei/gas. Fee history may be unavailable without blocking valid independent fee selection.
4. Click **Preview transaction and fees**. Expect a normal **WALLET gas estimate**, sufficient funds and the explicit unsigned type-2 request: chainId 0x7bf, maxPriorityFeePerGas 0x0, maxFeePerGas 0xe at current rates, no gasPrice field, zero native value for createInvoice, and the verified contract as recipient. The 0.001 invoice amount is encoded in calldata, not sent as createInvoice value.
5. If the zero-tip derivation is used, the wallet estimate panel explains it. Both experimental/local compatibility controls must remain disabled and unchecked. Do not enable fallback or change the wallet RPC to obtain a preview.
6. This retest stops at the valid unsigned preview. Do not click merchant create/customer pay or approve/send a transaction during this read-only check. Wallet approval remains a separate explicit action.
7. If preview still fails, retain the selected-provider fee diagnostic JSON and the precise failing stage. It will distinguish a missing method from malformed data, a changed chain, insufficient funds or a genuine simulation failure. No arbitrary fee or revert override is implemented.

To load the updated shared fee code into the API process as well, restart only the API with the normal profile (do not start a second instance):

```powershell
npm.cmd --prefix .\apps\api run start:testnet
```

Stop the existing API first with Ctrl+C if it is running in a foreground terminal. For the background API created by the Testnet setup, use the following identity-checked stop block from the repository root, then the start command above in a separate/foreground terminal. It leaves the bot and Hardhat running:

```powershell
$workspace=(Resolve-Path .).Path
$state=Get-Content .\apps\api\data\testnet-processes.json -Raw | ConvertFrom-Json
$process=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$state.apiPid)
$script=Join-Path $workspace 'apps\api\dist\testnet-server.js'
if($process){
    if($process.Name -ne 'node.exe' -or -not $process.CommandLine.Contains($script)){
        throw 'Saved API identity changed; inspect the current API process before stopping it.'
    }
    Stop-Process -Id $process.ProcessId
}
```

The startup profile still verifies chain/receipt/runtime code and selects RPC 4 first, with RPC 5 as the initial read-only availability backup. It does not modify MetaMask's working RPC 5 configuration. The API shared change is built but the existing API process was left running; its current direct-zero fee path already works.
