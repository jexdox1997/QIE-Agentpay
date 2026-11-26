# Experimental local QIE compatibility

## Findings and scope

The user's real-extension report establishes matching chain 31337, genesis/anchor/latest hashes, bytecode hashes and 100 ETH balances. Full/minimal/complete backend estimates succeeded, and all matching backend and QIE eth_call simulations succeeded. All three QIE estimation requests failed with code 3. EIP-6963 and window.qie were the same provider object. This isolates the observed failure to the wallet estimation path; its internal cause remains unconfirmed. Code 3 is not universally safe to ignore.

An explicit, read-only backend-estimated path is implemented for this local-development case. It is off by default, separate from the existing fallback checkbox, and unavailable for MetaMask, Testnet or Mainnet. It does not change the global error classifier or normal/public-network fallback policy.

## Required checks

- The backend must be configured for chain 31337 with a loopback RPC, web origin and listener. Availability is advertised in invoice config; the endpoint is closed by default otherwise.
- Read-only web3_clientVersion and hardhat_metadata must identify a non-forked Hardhat instance on 31337. Instance identity and head must remain unchanged while obtaining the backend quote.
- Only the selected QIE Wallet provider can use the mode. The user must explicitly check **Experimental local QIE compatibility (Hardhat 31337 only)**. Consent is not persisted and is cleared on wallet state refresh/account/network changes. Changing consent invalidates the preview.
- Backend invoice/merchant/readiness validation derives the unsigned transaction; the route accepts only kind and from, never arbitrary RPC methods or transaction calldata.
- The browser independently reconstructs intent and validates chain, authorized account, contract runtime hash, sender, recipient, exact calldata/value, fees, block limit, sufficient latest/pending balances and all quote arithmetic using the existing strict validator.
- Backend and wallet genesis, anchor, latest and final head hashes must match; latest/head must still equal the quoted anchor. Runtime hashes and anchored/pending balances must match the configured contract and quote. An advancing local chain requires a fresh preview.
- Full, minimal and complete envelopes must each have fresh successful backend and wallet eth_call simulations. The complete envelope includes the actual explicit gas and fees. Nonempty or failed call results block the mode.
- All three wallet estimates must independently fail with numeric code 3 and conservative classification rpc. Revert/funds/rejection classifications, nonempty hex error data, standard revert selectors, nested conflicting codes, missing evidence or successful estimates do not qualify. In particular, ambiguous echoed nonempty calldata remains blocked.
- Evidence and quote must remain within 30 seconds. Existing fee/amount/intent checks remain mandatory; code/account/chain/balances/execution are rechecked after probing, and the final wallet head must still match the anchor.
- No report or preview signs anything. The existing separate create/pay click is still required, reconstructs the action again, runs a fresh diagnostic path and then requests normal wallet approval. The wallet remains free to reject the transaction.

## Gas calculation

The local-only quote compares full, minimal and complete backend estimates and buffers the highest by 20%, rounded up. It re-estimates the resulting complete envelope after changing its gas limit. Hardhat can slightly increase its reported estimate when the supplied gas limit changes. Up to eight bounded passes are allowed; failure to stabilize or exceeding the block limit stops the operation.

For the fixed automated fixture, max(148396,148396,148781) produces 178538 gas. This is an example, not a hardcoded production value. Live estimates vary with calldata and complete-envelope gas fields. Maximum fee, required balance and fee display are recomputed for the accepted highest estimate and buffered limit. Legacy/EIP-1559 fee conflicts remain prohibited.

## Actual validation results

Commands run:

```powershell
npm.cmd --prefix .\apps\api run check
npm.cmd --prefix .\apps\web run check
```

- API: typecheck passed; 33 tests passed; build passed.
- Web: typecheck passed; 156 tests passed; build passed.
- Regression coverage includes create/pay, opt-in, wrong wallet/chain, public and non-loopback configuration, non-Hardhat/forked/changed instance, stale quotes, genuine/ambiguous revert errors, failed backend/wallet calls, mismatched block/code/balance/transaction evidence, insufficient gas coverage, fee validation, stabilization and bounded failure. MetaMask's existing regression suite passes.
- Live read-only validation on the existing Hardhat node passed through a controlled bridge that deliberately returns code 3 for estimates and forwards only allowlisted reads. It was **not the real extension**. A fresh synthetic invoice with amount 1000 wei produced initial estimate 148347, initial complete estimate 148732, stabilized highest estimate 148821, buffered limit 178586 and maximum fee 491111500000000 wei. Sufficient funds: yes. Block remained 1 before and after. No invoice was stored and no transaction was signed or broadcast.
- The first live attempt correctly failed closed at the original three-pass stabilization bound; a bounded eight-pass implementation and regression tests resolved that local estimator behavior.
- No Solidity, credentials, deployment authorization or public-network deployment configuration was changed. No reset, deployment, broadcast or GitHub push was performed.

## Manual browser verification without submitting

Leave Hardhat running and leave the existing deployment intact. Restart only the API using the existing terminal/process:

```powershell
npm.cmd --prefix .\apps\api run dev:local
```

The rebuilt signing interface is served by this API. Hard-refresh the invoice URL at http://127.0.0.1:3000/wallet/#INVOICE_ID with an unexpired prepared invoice.

1. Select QIE Wallet. Confirm chain 31337, merchant address, contract verification and 100 ETH balance.
2. Leave both compatibility checkboxes off. Preview should retain its normal estimation failure; nothing is submitted.
3. Check only **Experimental local QIE compatibility (Hardhat 31337 only)**. Click **Preview transaction and fees (read only)**.
4. Expect **EXPERIMENTAL LOCAL QIE COMPATIBILITY**, the highest backend gas estimate and buffered limit, explicit unsigned gas/fee fields, and a statement that no wallet gas estimate is claimed and wallet approval is required. The wallet panel must still state that its estimation failed.
5. Do not click create/pay during this read-only verification. Changing accounts or refreshing wallet state should clear consent. Re-enabling it requires another complete preview.
6. Select MetaMask: the experimental checkbox must be disabled and normal estimation must remain available. On Testnet configuration the checkbox and backend experimental endpoint must remain unavailable; do not submit any public-network transactions.
7. Unexpected failures must remain blocked. Keep the read-only diagnostic report for investigation; do not change revert guards to obtain a preview.

## Remaining limitations

This is a bounded local development compatibility path, not a fix inside QIE Wallet and not a public-network recommendation. RPC/provider data are trusted within the local development environment; matching metadata cannot defend against a malicious local service or extension. State can change after a preview, so the send path reruns verification before requesting approval. Wallet approval time and later state changes still prevent a guarantee of execution or final fees.

The actual extension must still be tested with this rebuilt interface. Its approval implementation may independently call its broken estimation path even when explicit gas/fees are supplied; the app cannot safely override that behavior. If it does, keep it blocked, use the normal MetaMask alternative for local work and give wallet maintainers the sanitized evidence. No real-extension approval or transaction success is claimed here.
