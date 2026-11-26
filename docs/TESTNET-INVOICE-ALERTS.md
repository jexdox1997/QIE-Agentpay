# Invoice retrieval and Telegram consent — 25 November 2026

## Findings

Existing invoice: `0x674c79e95fa60add297e1632ef2b3a63f9180ba8b7b5ad05f8c4c4c71dc70f18`.
Creation transaction: `0xbacefb9922644214aa3260e967b8d2198a80bf947f9c807d9cbe054267e9bbf8`, block 9955976.

Both Testnet RPC endpoints returned the same independently verified unpaid invoice: merchant `0x745DEC0F5766fe154EFDeD735FC628023BF20863`, amount 0.001 QIE, matching creation receipt/canonical block. The database contains its original Telegram subscription and notification authorization is **false**. No subscription/chat identifier or signature was printed.

The alert button refreshes the invoice before calling MetaMask signMessage/personal_sign. A failed read clears invoiceReady and the handler stops with “Invoice is not ready” before any wallet signature request. This is the confirmed reason the UI can show no MetaMask popup while reporting invoice verification failure. The priority-fee warning is separate: message authorization does not require gas estimation or a blockchain transaction. Fee-selection logic was not modified.

Historical HTTP 500 attribution remains limited: the old API stderr was empty and stdout contained only startup lines. The old error handler converted uncaught provider errors into generic INTERNAL_ERROR/500 without recording their stage. Those exact historical exceptions cannot be reconstructed, and no original live 500 was reproduced during this investigation. We do not claim a proven RPC4 outage.

A confirmed retrieval defect was excessive work on every read: the code scanned 13 history ranges (23 RPC calls) even though the database already contained the creation transaction hash. Samples were:

| Endpoint | Original full-verification read samples |
| --- | --- |
| RPC4 | 23.080 s, 15.743 s, 15.627 s; all successful |
| RPC5 | 19.929 s, 15.434 s, 25.218 s; all successful |

The browser previously timed invoice reads out at 20 seconds. Thus healthy verified reads could exceed its deadline, while each additional RPC request also increased exposure to transient failures. Original running API samples returned 200/unpaid in 16.623, 14.112 and 14.968 seconds.

Further optimized-path sampling observed a real **eth_getCode TIMEOUT on RPC5**, now recorded with a safe method/code. Other optimized reads succeeded: RPC4 12.076 and 13.064 seconds; RPC5 7.078 seconds. These samples do not establish RPC5 as more reliable; RPC4 remains primary, RPC5 startup availability backup. MetaMask's working RPC5 configuration was not modified.

## Changes

- Saved/submitted transaction hashes and bounded in-memory receipt-hash hints avoid repeated history scans. These are **hints, never cached confirmation**. Each read independently verifies current contract code/chain/state, receipt status, exact contract/invoice/merchant/amount/expiry or payer/paid timestamp, receipt log inclusion, canonical block and confirmations. Invalid/unconfirmed/missing hints cannot establish a verified invoice; bounded history discovery remains available when required proofs are missing. No new persistent index or database schema migration was added.
- For this invoice, verified reads now use **10 RPC calls, zero history scans**. New running API samples returned 200/unpaid in **7.572, 12.902 and 10.576 seconds**, with matching creation hash and notification metadata.
- Recognized provider read failures now produce stage-specific 502/503/504 responses rather than falling through to generic 500. Safe logs contain the failed method, whitelisted code/numeric RPC code and timestamp; no raw errors, payloads, signatures, credentials or environment dumps. Unexpected application failures still correctly return 500 and log only safe operation/code/status metadata.
- Invoice GETs have a 30-second browser deadline. Failures visibly disable signing and explain current verification is unavailable; a previous verified view is not silently treated as current.
- Invoice responses expose `notificationAuthorization: { available, authorized }`, derived from the persisted, signature-verified subscription flag. Authorized responses suppress the signing message. The API also rejects notification authorization for a different deployment while retaining exact merchant-message signature verification and subscription binding.
- Telegram consent now visibly progresses through invoice verification, waiting for MetaMask message approval, saving/verifying the merchant signature and refreshing status. Successful verified state displays **Telegram payment alerts enabled** and disables repeat authorization. Already-enabled alerts need no new signature. Rejection, wrong merchant, RPC failure and uncertain save/refresh outcomes have distinct safe messages. Uncertain outcomes tell the user to refresh rather than sign again.
- The signature flow still checks wallet chain, contract code, merchant address, exact chain/contract/invoice/subscription message and wallet changes before submission. It uses a message signature, not sendTransaction. Receipt, balance, payment verification and notification deduplication protections remain in place.

## Preservation and activation

A consistent SQLite backup was created using node:sqlite backup, while reading the source database without mutation:
`apps/api/data/invoices-testnet.before-alert-fix-20261125.sqlite`.

The existing Testnet database and invoice were retained. Only the identity-verified API was restarted to activate the new code, using RPC4 preference and the existing Testnet startup guard. Current API PID: 37408 (recorded in ignored apps/api/data/testnet-processes.json). The existing bot stayed running. No alert authorization was granted by the agent; three live API reads returned available:true, authorized:false and a valid authorization message, without printing the message itself.

New safe API logs: `apps/api/data/testnet-api-alerts.stdout.log` and `testnet-api-alerts.stderr.log`. Original logs were preserved. The restarted API's stderr was empty after three successful live reads. No invoices were prepared or changed, no payment or transaction was sent, no wallet message signature was requested from the actual merchant, no contract was redeployed and no Hardhat reset or GitHub push occurred. Deployment authorization remains disabled.

## Validation

- API typecheck, **59 tests**, build passed. Coverage includes hinted/cached receipt revalidation, bad/missing/reorged/unconfirmed proofs, paid-event payer/amount/time validation, safe RPC failures, persisted consent state, wrong merchant/signature/deployment rejection.
- Web typecheck, **196 tests**, build passed. Includes normal consent progress/success, already-enabled state, no signature on failed invoice refresh, refresh recovery, message rejection, wrong merchant, failed/uncertain saving and post-save status verification failure. Wallet/RPC/signature requests are mocked in those UI tests.
- Bot typecheck, **27 mocked tests**, build passed, including notification deduplication and ambiguous-delivery protections. No live Telegram messages were sent to test replies.
- Live existing invoice verification passed through both RPCs and through the restarted API. No live authorization POST or signature request was made.
- Fee-selection and Solidity files were not changed. No public-network transaction-bearing tests were run.

## Exact retest

1. No additional restart is needed: the API and web changes are active. Hard-refresh this **existing** invoice URL with Ctrl+F5:

   http://127.0.0.1:3000/wallet/#0x674c79e95fa60add297e1632ef2b3a63f9180ba8b7b5ad05f8c4c4c71dc70f18

2. Select Connect MetaMask and keep its working Testnet chain 1983/RPC5 settings. Select the merchant address. Let current wallet and contract checks finish.
3. Click Refresh status if necessary. Expect unpaid — verified on chain while the original expiry is still in the future. The invoice's expiry was not changed; an expired invoice must remain expired and cannot be paid.
4. With current available:true/authorized:false metadata, the status explains that alerts are not enabled. Click **Optional: authorize Telegram payment alerts** and observe its progress.
5. After a successful fresh invoice read, MetaMask should request a **message signature**, identifying QIE AgentPay, chain 1983, the contract, this invoice and its subscription. This authorizes only the original Telegram conversation. No gas payment or blockchain transaction is required. If you choose to enable alerts, approve only that matching message. Decline any transaction/payment request; do not click create/pay.
6. After backend signature verification and status refresh, expect **Telegram payment alerts enabled**, a disabled authorization button and `notificationAuthorization.authorized: true` in the invoice response. Refresh again to check persistence; no repeat signature is needed.
7. If the read fails, the app must leave signing disabled, show the verification failure and make no signature request. Refresh status to retry. If saving was unverified, refresh before signing again: the grant may already have been saved.
8. If status reaches “Waiting for MetaMask message signature approval” but no prompt is visible, open MetaMask and check its pending message request/unlock state yourself. If failure persists, report that exact progress stage and the safe API log event; no wallet security prompt is bypassed.

Read-only status inspection:

```powershell
$invoiceId='0x674c79e95fa60add297e1632ef2b3a63f9180ba8b7b5ad05f8c4c4c71dc70f18'
$result=Invoke-RestMethod ('http://127.0.0.1:3000/api/invoices/'+$invoiceId)
$result | Select-Object invoiceId,status,confirmed,notificationAuthorization
Get-Content .\apps\api\data\testnet-api-alerts.stderr.log -Tail 30
```

Future API restarts use `npm.cmd --prefix .\apps\api run start:testnet` after stopping the current API instance. The bot needs no restart for these additive invoice metadata fields. No backend-primary change to RPC5 is recommended on the current measurements.
