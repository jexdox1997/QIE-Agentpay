# Phase 5 implementation and verification report

Verified locally on 2026-11-21. All Phase 5 implementation milestones are complete for the local prototype. Browser-extension approval and real Telegram delivery remain manual checks; no public deployment or public-network payment was attempted.

## Milestone status

| Milestone | Implementation | Verification |
| --- | --- | --- |
| Backend invoices | Complete: prepare/read/status/payment endpoints, strict input validation, random bytes32 IDs, precise wei conversion and unsigned calldata | API tests and real local HTTP flow passed |
| Telegram commands | Complete: `/invoice`, `/invoice_status`, `/payment`, `/help`, private-chat preparation and safe local signing links | Mocked Telegram command tests passed |
| Noncustodial signing interface | Complete: explicit connect/create/pay/notification-consent actions; chain, bytecode, account and invoice checks | Build, EIP-1193 tests and real contract integration passed; visual preview unavailable |
| Event/payment tracking | Complete: contract state plus canonical successful receipt and event verification, confirmation thresholds and submitted transaction states | Receipt mismatch, wrong hash/contract/amount, reorg, removed log and confirmation tests passed |
| Durable notifications | Complete: merchant authorization, authenticated bot API, SQLite unique claims, restart-safe deduplication and acknowledgement | Concurrent bot ticks, ambiguous sends and backend restart tests passed using mocked Telegram transport |
| Local development and documentation | Complete: key-banner-suppressing Hardhat launcher, loopback-only deployment, public-address funding, API/bot local launchers and shared-token setup | Local deployment, API startup, wallet-page HTTP response and complete HTTP payment flow passed; exact commands are in the root README |

## Actual results

Every command below completed with exit status 0:

| Component | Build | Typecheck | Tests |
| --- | --- | --- | --- |
| `apps/contracts` | Passed; compiled artifact/interface export up to date | Passed | 70 passed, 0 failed |
| `apps/api` | Passed | Passed | 30 passed, 0 failed |
| `apps/bot` | Passed | Passed | 18 passed, 0 failed |
| `apps/web` | Passed; browser bundle generated | Passed | 4 passed, 0 failed |
| Standalone `test:phase5` | Uses the compiled local contract | Included above | 1 passed, 0 failed; this is the same integration test included in the 70 contract tests |

There are 122 tests across the four suites. The standalone integration run repeats one of those tests rather than adding another unique test.

The new web app initially had one low-severity esbuild development-server advisory. Its direct development dependency was updated to the patched `^0.28.1` range; the resulting installation audit reports **0 vulnerabilities**. This does not replace a fresh dependency audit of the other apps; earlier Hardhat development-tooling audit findings are documented in the contracts README.

```powershell
npm.cmd --prefix .\apps\contracts run check
npm.cmd --prefix .\apps\api run check
npm.cmd --prefix .\apps\bot run check
npm.cmd --prefix .\apps\web run check
npm.cmd --prefix .\apps\contracts run test:phase5
```

The dedicated integration test uses two local Hardhat signers behind an EIP-1193 development-wallet adapter and invokes the actual browser `buildAction` function. It rejects a different merchant, creates the invoice through the correct signer, verifies confirmed creation, constructs and pays exactly 1,001 wei, and verifies paid state plus receipt/event proof. It rejects underpayment, duplicate payment and expired payment. Missing receipt evidence prevents notification claims. A mocked Telegram send succeeds while its acknowledgement fails; reopening SQLite and restarting the notifier still produces only one send.

A separate persistent-node HTTP smoke test completed `prepared -> unpaid -> paid` through the real Express routes, using the loopback Hardhat RPC only. It verified a 0.25-native-unit payment, exact merchant balance increase, matching creation/payment receipt hashes, and disabled further payment instructions. The signing page returned HTTP 200 with Content-Security-Policy set.

## Verification boundaries and blockers

- Browser preview could not run: the browser access host was unavailable. No claim is made that a real browser-extension wallet popup was manually approved. The shared transaction builder and wrong-chain/account/bytecode protections were exercised programmatically.
- No live Telegram bot was launched for verification and no real Telegram message was sent. Command handling and delivery/deduplication use mocks. A manual Telegram demo needs the user's existing bot token, a private conversation, network access to Telegram and merchant notification consent.
- No failing tests remain. The existing preflight integration emits a non-fatal Hardhat `network.connect()` deprecation warning. A second local-node launch encountered an already running local node; the verified existing loopback node was used successfully for deployment and HTTP testing.
- QIE Testnet RPC connectivity and Testnet deployment remain outside this verification. The prior connectivity blocker is not claimed to have been resolved.

## Security and operational limitations

1. **At-most-once notification delivery.** A claim is persisted before sending. A crash, network failure, or lost acknowledgement can suppress an alert; uncertain sends are never retried automatically. This prevents duplicates but is not guaranteed exactly-once delivery. An operator must reconcile uncertain deliveries manually.
2. **Local prototype access model.** The API binds to loopback by default. Invoice preparation/read/submission routes do not implement user login, rate limits, production tenancy or invoice-metadata privacy. Invoice IDs and descriptions should not be treated as secret. Unverified hash submissions are capped at 20 per prepared invoice; this is a storage bound, not abuse prevention.
3. **RPC trust and confirmations.** Receipt/block/event checks trust one configured RPC and use the configured confirmation depth, defaulting to one for Hardhat. They are not an independent light client or proof of permanent finality. Future public use needs an appropriate confirmation policy, monitoring and RPC availability strategy.
4. **Indexing scale.** The tracker rescans relevant logs in 1,000-block pages and rechecks receipts while reading invoices or polling notification claims. It does not provide a scalable indexed chain database, a global scan deadline or independent background notification worker when the bot is stopped.
5. **Wallet support and duplicate attempts.** Notification consent uses EOA message-signature recovery; EIP-1271 smart-contract-wallet consent is not implemented. Browser pending locks are per session; another browser or a manually cleared lock can still submit an attempt. The immutable contract is the final duplicate-payment guard, and a reverted duplicate attempt can consume gas.
6. **Restart versus chain reset.** Persist the SQLite database for backend/bot restarts on the same chain. A fully reset Hardhat chain is a different history; archive the previous local database and use fresh deployment metadata. SQLite and environment files are local plaintext and rely on local filesystem access controls.
7. **Prepared data is not authority.** An arbitrary client can prepare an invoice for a public address, but only that merchant can create it on chain and authorize its Telegram subscription. Mismatched on-chain merchant/amount/expiry fail closed. The contract uses global invoice IDs; this work does not change that existing contract design or prevent another merchant from claiming a known ID first.

## Safety confirmation

All deployment/payment transactions performed for this work were on local chain 31337, using either an ephemeral Hardhat network or `http://127.0.0.1:8545`. No QIE Testnet or Mainnet transaction was signed or broadcast. Contract deployment authorization was not changed and remained explicitly false when checked. No wallet private key or seed phrase was collected or printed; Hardhat's key banner was suppressed. No Solidity payment logic was changed, and no Git commit or push was performed.

The API and Hardhat processes used for the persistent-node smoke test were stopped after verification. Ignored public deployment metadata and the local smoke-test database were retained; follow the README's chain-reset guidance before reusing old invoice links with a newly started chain.

See [the root README](../README.md) for exact PowerShell installation/startup commands, public-address-only funding, the manual two-wallet demo, API payloads and reset instructions.
