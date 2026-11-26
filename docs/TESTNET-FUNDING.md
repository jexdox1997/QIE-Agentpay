# QIE Testnet development-wallet funding completed

Completed: 2026-11-24T11:02:43.464Z. Exactly the two authorized native QIE transfers were sent through RPC 4. RPC 5 independently verified each receipt and all final balances. The merchant transfer was confirmed by both endpoints before the customer transfer was submitted.

Sender: 0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72. Chain ID: 1983.

## merchant

- Recipient: 0x745DEC0F5766fe154EFDeD735FC628023BF20863
- Amount: 0.01 QIE
- Transaction: 0x886a29de9ec6321b1b79fb9b0e4768841490c3f20a8b3a1c0119f21f4deccc50
- Nonce: 1; block: 9944039
- Successful canonical receipt verified through both RPC endpoints.
- Gas used: 21000; effective gas price: 7 wei/gas.
- Actual fee: 147000 wei = 0.000000000000147 QIE.

## customer

- Recipient: 0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F
- Amount: 0.05 QIE
- Transaction: 0x5251197618510a5d8f86853f169857dd59e576e42280ef9afe3e0f80857b4be4
- Nonce: 2; block: 9944046
- Successful canonical receipt verified through both RPC endpoints.
- Gas used: 21000; effective gas price: 7 wei/gas.
- Actual fee: 147000 wei = 0.000000000000147 QIE.

Total actual fees: 294000 wei = 0.000000000000294 QIE.
Remaining deployment wallet balance: 1.93999999999592397 QIE.
Confirmed and pending sender nonces: 3.
Final latest and pending balances agree on RPC 4 and RPC 5: merchant 0.01 QIE; customer 0.05 QIE.

The live running API reports the funded balances on chain 1983. Existing API/bot processes and credentials were preserved. Funding authorization was process-only and restored to false; deployment authorization remains false.

Public audit record: apps/contracts/deployments/funding-testnet-2026-11-24.json. It contains public hashes, nonces, receipt evidence and balances, never private keys or signed transaction bytes. The helper refuses to repeat an operation when this record exists and requires the expected starting nonce 1. Do not delete the record or rerun funding to continue invoice testing.

Validation: script syntax check passed; read-only preflight passed; both live receipts, canonical blocks, exact sender/recipients/amounts, final balances and sender accounting independently verified. No submission was retried; no uncertain outcome occurred. No unrelated application tests were rerun for this operational task.

No invoice was created or prepared, no contract redeployed, no Mainnet operation performed and no GitHub push occurred. No further blockchain transaction is authorized. Actual merchant invoice creation and customer payment still require explicit approval.
