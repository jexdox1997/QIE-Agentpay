# QIE provider investigation — 24 November 2026

The real extension failure is not yet diagnosed. Browser automation could not access the installed browser. No claim is made that custom-chain estimation is unsupported, that requests route to a different network, or that the contract genuinely reverts through QIE Wallet.

Confirmed application finding: `safeFeeError` treats any nonempty hex `error.data` of at least four bytes as revert evidence. Echoed transaction calldata can therefore produce the same generic revert label. The regression test demonstrates this ambiguity. The classifier and fallback guard remain unchanged and fail closed. A CALL_EXCEPTION code or revert message also does not establish execution on the intended network.

## Changes

Open the transaction diagnostics section, expand **QIE provider investigation (read only)** and click **Compare QIE providers and backend**. The new invoice-scoped API endpoint `/api/invoices/:invoiceId/provider-diagnostics` accepts only `{kind,from}` and reuses the existing invoice/merchant/readiness validation. It derives the transaction itself; it is not a general RPC proxy.

The browser compares the announced EIP-6963 QIE provider with `window.qie` without changing the selected provider or requesting authorization. `sameProviderObject: true` means these are two references to the same implementation, not independent transports.

Each transport receives identical full (chain/type/fees, no gas), minimal (from/to/data/value only), and complete (including buffered gas) estimation requests and matching `eth_call` requests. Calls are simulations only. Chain IDs before/after, genesis and anchored block hashes, deployed-code hashes and anchored balances help investigate routing. Matching values are supporting evidence, not cryptographic proof that every method uses the same upstream.

Errors retain bounded nested paths, numeric/recognized codes, recognized message fragments, hex-data length, equality with calldata and standard revert-selector flags. Other text and arbitrary fields are withheld, including URLs, payloads, raw transactions and unknown strings. The panel intentionally does not display complete upstream messages or decode revert strings. It never writes provider errors to the console. Each request has a ten-second deadline.

No diagnostic result enables fallback, selects a provider, signs, broadcasts, switches networks or modifies invoice state. Existing revert/funds/rejection protections and MetaMask behavior remain intact.

## Actual validation

- Web: typecheck, 113 tests and build passed.
- API: typecheck, 31 tests and build passed, including diagnostic route authorization and rejection of arbitrary RPC input.
- Real local Hardhat read-only simulation used a fresh random invoice ID, existing contract and existing merchant, without preparing/storing an invoice. Chain 31337; balance 100 ETH; deployed runtime hash matched.
- Full and minimal estimates both returned 148396 gas. Complete envelope estimation also succeeded (0x2452d gas); all three eth_call simulations returned 0x. Block number remained 1 before and after. The EVM did not reject this simulated local invoice.
- An initial probe using an existing SQLite preparation could not complete; the separate successful simulation above did not read credentials or mutate that database.
- QIE extension probes could not be run here: browser access host unavailable. Automated tests use mock providers; they do not establish real extension behavior.
- Initial sandbox test execution failed at Node's OS user-info call (ENOMEM); checks passed when rerun with approved execution outside that sandbox.

## Browser verification

Leave Hardhat running. Restart only the existing API process with the command below, then hard refresh the invoice URL. Use an unexpired prepared invoice and the already-authorized merchant on chain 31337.

```powershell
npm.cmd --prefix .\apps\api run dev:local
```

1. Select Connect QIE Wallet and confirm the displayed merchant, chain, code and balance checks.
2. Expand the investigation panel and click its compare button. Do not click create/pay; fallback consent may remain unchecked.
3. Compare backend, eip6963 and windowQie results. Copy the displayed sanitized JSON for analysis; it contains public addresses and unsigned invoice calldata, so share only as appropriate.
4. If chain IDs agree but anchor/code hashes differ or an anchored block is missing, investigate extension RPC routing. Matching genesis alone is insufficient, especially across local Hardhat instances.
5. If backend and wallet eth_call succeed while only wallet estimation fails for identical envelopes, the evidence points to method-specific wallet/RPC handling, not a demonstrated EVM revert. Check the nested error code and dataMatchesCalldata flag.
6. If minimal succeeds while full fails, inspect envelope parsing/fee handling. This report does not automatically authorize a compatibility retry or fallback.
7. If wallet eth_call also fails, compare hashes, balances, envelope and error evidence before attributing it to contract logic. An actual matching revert requires further investigation; do not override it.
8. If both entry points share the same object and failures, changing discovery methods cannot provide an independent workaround.
9. Select MetaMask and use its existing preview to verify the alternative remains functional, without submitting.

Next step: collect this report from the real extension. An extension defect/custom-network limitation is a hypothesis until that evidence is available. If only QIE estimation fails against matching state while calls pass, provide the sanitized report and extension version to the wallet maintainers. No additional fallback relaxation is warranted now.


Subsequent real-extension evidence and the separate guarded experiment are documented in [experimental local compatibility](QIE-LOCAL-COMPATIBILITY.md). The diagnostic panel itself still never authorizes fallback or signing.
