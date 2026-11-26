# Local createInvoice gas and fee investigation

Verified on 2026-11-23 using read-only requests and estimation against the existing local chain. No reset, redeployment, mining, funding, transaction submission, key change or public-network operation was performed.

## Confirmed findings

The merchant is `0x745DEC0F5766fe154EFDeD735FC628023BF20863`; the contract is `0x5FbDB2315678afecb367f032d93F642f64180aa3`. Both latest and pending RPC balances are 100 native ETH units. Latest and pending nonces are zero. The local block remained `0x1` before and after the live estimation.

`eth_feeHistory` works with `['0x4','latest',[50]]`; the short local history returned three base-fee entries starting at block zero. `eth_estimateGas` works for both a synthetic unsigned createInvoice simulation and an existing unexpired local merchant preparation. The latter also passed estimation with the complete type-2 envelope and buffered gas limit.

| Field | Existing preparation simulation |
| --- | --- |
| From | Merchant address above; lowercase on the JSON-RPC wire |
| To | Contract address above; lowercase on the JSON-RPC wire |
| Data | ABI-encoded `createInvoice(bytes32,address,uint256,uint256)`; selector `0x28ae5390`, 132 bytes total |
| Value | `0x0`; invoice amount belongs in calldata, not transaction value |
| Chain | `0x7a69` / 31337 |
| Type | `0x2` / EIP-1559 |
| Estimated gas | 148,396 |
| Buffered gas limit | 178,076; rounded-up 20% buffer |
| Current base fee | 875,000,000 wei/gas / 0.875 gwei |
| Priority fee | 1,000,000,000 wei/gas / 1 gwei |
| Maximum fee per gas | 2,750,000,000 wei/gas / 2.75 gwei; twice base fee plus tip |
| Legacy gasPrice in the outgoing request | Absent; no conflicting fee fields |
| Maximum buffered transaction fee | 0.000489709 ETH |
| Latest / pending balance | 100 ETH / 100 ETH |
| Sufficient RPC-reported funds | Yes |

These values describe the tested preparation and block; they are not permanent gas/fee constants. Every preview and subsequent user-requested submission recalculates them.

## What was and was not a root cause

Source inspection found that the previous app called `signer.estimateGas(tx)` and discarded the result. Its application-level request specified `to`, `data`, zero `value` and chain ID, but left `from`, final gas and fees to ethers/MetaMask. Installed ethers source confirms that JsonRpcSigner adds the signer's `from` and estimates gas if `gasLimit` is absent before calling `eth_sendTransaction`. Therefore an omitted application-level `from` does not establish that the actual request had a missing sender. No conflicting legacy/EIP-1559 fee fields were found in the old construction.

The app's implicit gas/fee construction and lack of a transaction preview have been corrected. They were an observability/control weakness, not a proven explanation for MetaMask's incorrect popup balance. Direct local RPC checks establish sufficient funds and functioning fee/estimation methods; they do not prove what MetaMask's internal controller sees. The historical popup request/error could not be captured because browser access was unavailable. Stale internal wallet state, a separate cached fee/balance path or another RPC view remain hypotheses. No claim is made that MetaMask's internal zero-balance display is fixed.

The implementation was checked against installed ethers source and the [ethers JSON-RPC provider reference](https://docs.ethers.org/v6/api/providers/jsonrpc/).

## Implementation

- A shared read-only estimator in `apps/api/src/invoices/fee-estimate.ts` validates the chain and unsigned envelope, checks latest/pending balances, probes fee history, reads fee data, selects one fee mode, estimates the fee-bearing request, adds a 20% gas buffer and re-simulates the complete final envelope. Quantities use integer wei arithmetic. It never signs or submits.
- EIP-1559 blocks use `maxFeePerGas` and `maxPriorityFeePerGas` without `gasPrice`; legacy blocks use only `gasPrice`. Missing feeHistory is an explicit warning rather than a reason to lose otherwise available direct fee data. There is no submission retry or automatic legacy resubmission.
- The wallet page has a **Preview transaction and fees (read only)** button. It shows the exact normalized unsigned request, gas estimates, fee caps, maximum total required, funding status and wallet/API comparison. RPC errors are mapped to fixed safe stages/categories; raw upstream errors and sensitive payloads are withheld.
- `POST /api/invoices/:invoiceId/estimate` accepts only `{kind: 'create'|'pay', from: publicAddress}`. It derives calldata, contract address, chain and value from the verified invoice; it is not a generic RPC/transaction proxy. Merchant mismatch, expired preparation and incorrect invoice state are rejected.
- A later explicit Create/Pay click repeats the preview, verifies the intent/account/chain again, rejects insufficient funding, and passes the quote's explicit gas and mutually exclusive fee fields to ethers. Tests prove ethers' serializer produces the same normalized request shown in the preview. It is not submitted merely by loading the page or running a preview.

## Actual validation

```powershell
Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
npm.cmd --prefix .\apps\web run check
npm.cmd --prefix .\apps\api run check
```

Web build/typecheck passed: **38 tests passed, zero failed**. API build/typecheck passed: **31 tests passed, zero failed**. Added coverage includes exact serialized fields, mixed-case address normalization, zero creation value, EIP-1559/legacy exclusivity, feeHistory failure, tip fallback, gas buffer/block limits, pending-balance affordability, chain changes, safe RPC errors, API merchant authorization, and preview UI behavior with no transaction or settings methods permitted by the mocks.

The live check used public fields from the local preparation database opened read-only. It performed simulations only and confirmed an unchanged block number. Contract transaction tests were not run for this investigation. MetaMask confirmation UI and its actual injected RPC estimates remain unverified because the browser access host was unavailable.

## Browser verification

1. Keep Hardhat running. Restart **only the API** to load the new endpoint. The existing process returned HTTP 405 for the estimate route during verification, confirming it still had the old server code loaded. Do not run deploy, reset or funding commands.

   ```powershell
   # In the API terminal, stop only the API with Ctrl+C, then:
   Set-Location 'C:\Users\JEXDOX\Documents\DEV\TELEGRAM TOOLS\QIE-Agentpay'
   npm.cmd --prefix .\apps\api run dev:local
   ```

2. Open the existing full `/wallet/#<invoiceId>` link and press **Ctrl+Shift+R**. Connect/select the merchant and confirm chain 31337 and the two 100-unit balance reads. Use an unexpired prepared invoice.
3. Click **Preview transaction and fees (read only)**. This must not open a signature/transaction approval. Confirm `from`, `to`, `data`, zero `value`, chain `0x7a69`, explicit `gas`, `type: 0x2`, both EIP-1559 fields and no `gasPrice` in the displayed request.
4. Compare wallet/API gas, fee and latest/pending balance panels. Same-block estimates should be comparable; legitimate block/fee changes may cause differences. Failures show which read or validation failed instead of treating an unknown fee/balance as zero.
5. The preview is sufficient for a no-broadcast check. To inspect MetaMask's confirmation fee, explicitly click **Merchant: create invoice**, review the popup, and **reject** it rather than approving a transaction. The user-initiated click re-estimates immediately before opening the wallet.
6. If the panels agree on adequate funds and valid fees but MetaMask still reports zero/insufficient funds, the remaining mismatch is inside its approval/display path. Record only public fields and error text for further investigation; do not share keys, seed phrases, signed transactions or environment files. No wallet reset, credential change or dummy transaction is required by this fix.
