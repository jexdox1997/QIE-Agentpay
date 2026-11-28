# Phase 9.1 — Public Testnet demo recovery

November 28, 2026, Africa/Lagos. Recovery completed around **00:26 WAT**. No blockchain transaction, wallet signature, Mainnet activity, Gemini request, paid resource, Git commit or push occurred.

**Recovered signing interface:** https://learners-min-tribal-transit.trycloudflare.com/wallet/

**Telegram:** https://t.me/QIEAgentPayBot

This remains **QIE Testnet, chain 1983**, contract `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`, deployment block 9943672. Mainnet support is implemented/regression-tested, not deployed or live-verified. Mainnet-only hackathon eligibility remains unresolved. Reporting this demo URL does not submit or publish a hackathon entry.

## Findings and minimal remediation

### Invalid temporary Cloudflare tunnel

The old hostname failed DNS. Its still-running cloudflared repeatedly received `Unauthorized: Tunnel not found` from Cloudflare while retrying registration. A live local process was therefore insufficient evidence of a usable public tunnel. Cloudflare's exact reason for removing/invalidation of this temporary allocation could not be established from local logs; no claim of a confirmed account, billing or application-authentication problem is made.

Stopped only the path-verified old cloudflared and Caddy processes, started the restricted maintenance gateway, verified public work returned 503 and private paths returned 404, then created **one** replacement free Quick Tunnel. The official downloaded cloudflared binary's full SHA-256 still matched the previously verified release digest. No new binary/download, paid service or Cloudflare account was needed.

The API and bot were gracefully drained with their known console/process checks. Fresh post-drain consistent backups were verified before restart. Both were restarted with the exact replacement HTTPS origin; bot-to-API traffic stays on authenticated `http://127.0.0.1:3000`. The same SQLite files and credentials remain in use. The bot was started only after private API readiness and historical receipt checks passed. The gateway was opened only after isolated security checks and private API verification; the public smoke harness closes the tunnel on any security failure.

### Historical invoice HTTP 504

Sanitized API logs identify the errors as **`OPERATION_TIMEOUT`**, not an unverified payment acceptance or a contract revert. Fresh read-only RPC measurements showed variable upstream response times; RPC5's chain-ID probe exceeded 6 seconds and other successful calls took up to several seconds. An isolated historical-invoice trace on RPC4 performed 24 managed proof reads and completed with verified creation/payment receipts in **19,593 ms**, close to the unchanged **20,000 ms** operation deadline.

This supports an aggregate verified-read latency explanation. It does not prove a particular internal node defect or guarantee that future timeouts are eliminated. Both RPCs remain variable: a subsequent common-block probe took 7.2 seconds on RPC4 and 5.0 seconds on RPC5.

The only runtime RPC change is the recovery launcher's primary selection: **RPC4 primary, RPC5 backup**, replacing RPC5 primary. Both remain on the exact official Testnet allowlist. No deadline, proof check, retry budget, concurrency cap, fee logic, contract identity or compatibility exception was changed. No application source or served build was rebuilt/replaced. Final public paid-invoice verification completed in **10,860 ms**. Retry a failed read conservatively; never interpret a timeout/submitted hash as payment confirmation.

## RPC identity and failover verification

- RPC4 returned chain `0x7bf`, expected runtime hash, successful deployment receipt and matching canonical deployment anchor.
- RPC5 subsequently returned `0x7bf`. Both endpoints returned the same genesis hash `0x24c52787b369eff58e08c7c2109b8d3171131dc35c5b92d32a754ea479cd3c8c`, runtime hash and deployment receipt/anchor where measured.
- Both agreed on recent common block **`0x98cd5a`**, hash `0x7a5ff33537880c6482986ba3db36394dc563b52065be5b815bdbb43ef6a9241b`.
- The **165-test API regression suite passed**, including endpoint failure, replacement verification, canonical disagreement, deadlines, bounded retries, concurrency, RPC budgets, notification recovery and security controls. No deliberate outage was injected into the live service. The live backup's evidence was independently compared; regression fault simulation is distinct from a live failover event.
- Existing session pinning, circuit breakers and operation-scoped evidence checks remain enabled. Replacement RPC evidence cannot silently override conflicting deployment/canonical evidence.

## Validation results

| Check | Result |
| --- | --- |
| Isolated gateway security | **17 assertions passed**, on separate disposable loopback ports |
| Public gateway/security smoke | **47 assertions passed** against replacement URL |
| Public health | HTTP 200, 1091 ms |
| Public readiness | HTTP 200, 5699 ms |
| Public verified network | HTTP 200, chain 1983, 3359 ms |
| Public invoice configuration | HTTP 200, correct contract/start block, two confirmations, experimental mode false, replacement origin |
| Public historical paid invoice | HTTP 200, 10,860 ms; confirmed creation and payment with receipt proofs |
| Headers and transport | HSTS, CSP, `nosniff`; public plain HTTP cannot spoof HTTPS |
| Private/filesystem exposure | Internal routes, environments, Git files, databases/AI ledger, logs, backups, recovery files and unknown routes rejected |
| Authorization/origin security | Cross-origin preparation rejected; invalid same-origin input rejected; public cannot impersonate bot; forwarded/authorization stripping and spoofed-IP rate-limit behavior verified in isolation |
| Bot verification | Bot identity/webhook checks and local deterministic `/help`, `/network`, `/ai_usage` handler tests passed; signing-link origin matches replacement |
| Polling | One matching bot process; startup reports polling; no new polling conflict observed. Deterministic handler tests do not substitute for a fresh actual Telegram message acceptance. |
| Persistence | Both authoritative SQLite integrity checks `ok`; five invoices, three submitted records retained |
| AI | Same six attempt reservations, four remaining; zero model calls in checks; unchanged free-tier model, timeout, token budget and zero retries |
| Runtime | All 50 served/compiled runtime files unchanged; no Hardhat action |

Public security checks do not establish permanent availability or a comprehensive penetration test. Previous actual MetaMask browser acceptance applies to the old origin; the **replacement origin still needs a separate-browser/device connection and read-only preview check**. Do not sign/pay or send a natural-language AI request for that check.

## Current processes and private recovery material

| Role | PID | Launcher PID | Listener |
| --- | ---: | ---: | --- |
| API | 14296 | 11848 | 127.0.0.1:3000 |
| Telegram bot | 9840 | 18716 | Private API only; singleton polling |
| Caddy | 15984 | 18768 | 127.0.0.1:8787 |
| cloudflared | 18404 | 12452 | Outbound tunnel to gateway only |

PIDs are a timestamped snapshot. Verify executable path/command identity before any later stop; never kill a recycled PID blindly. The known old bot/API exited before their replacements started. Local ports 3000 and 8545 are not directly tunneled.

Authoritative database: `apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`.

AI ledger: `apps/bot/data/ai-usage.sqlite`.

Fresh verified post-drain backup: `backups/phase91-2026-11-27T23-22-49-760Z/`, containing invoice backup/manifest and consistent AI ledger backup. Earlier backups/recovery files remain. No restore/migration was applied. Diagnostic tracing is not a reason to restore an older database.

Ignored operational artifacts include `.checkpoint/phase91-rpc.json`, `phase91-peer.json`, `phase91-trace-4.json`, `phase91-backup.json`, `phase91-api-tests.log`, and `phase91-gateway-security.json`. Current process/origin state remains in `.checkpoint/phase7-state.json`; prior recovery state/launcher are retained separately. Do not commit or serve these files.

Sanitized runtime logs remain `.checkpoint/phase7-api-stderr.log`, `phase7-bot-stdout.log`, `phase7-bot-stderr.log` and `phase7-tunnel-stderr.log`. They append across restarts; compare timestamps after recovery rather than treating historical errors as new failures. Review locally without publishing logs or populated environments.

## Keep available through judging

1. Keep this computer powered, connected and awake. Avoid logout, reboot, stopping the hidden launchers or creating another bot/tunnel instance. Do not alter sleep settings automatically; operator should arrange an awake/power plan.
2. Check health/readiness occasionally and before sharing or recording, not in a tight loop. From PowerShell:

   ```powershell
   Invoke-RestMethod 'https://learners-min-tribal-transit.trycloudflare.com/health' -TimeoutSec 15
   Invoke-RestMethod 'https://learners-min-tribal-transit.trycloudflare.com/ready' -TimeoutSec 25
   ```

3. Open the wallet page from a separate browser/device. Connect MetaMask, confirm Testnet 1983 and inspect the existing invoice read-only. Do not approve a transaction or alert signature. An old signing link's hash can be retained while replacing its origin with the new one; the invoice itself remains in the same database. Bot-generated links now use the new origin.
4. Check `/network` or `/ai_usage` in Telegram if needed; these deterministic commands consume no AI request. Do not use natural-language prompts during this recovery acceptance. `/invoice` would create a new preparation; it is unnecessary for a basic availability check.
5. [Cloudflare Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) describes temporary hostnames and no uptime guarantee. A replacement can change the URL and requires the same coordinated origin/security procedure. Do not promise a permanent URL or fix this by exposing API/Hardhat directly.
6. If security or identity validation fails, close the known tunnel using `powershell.exe -NoProfile -File .checkpoint/phase7-close-tunnel.ps1`. Keep data and ledgers. Do not relax verification to restore availability.
7. If this tunnel disappears again, inspect DNS and sanitized registration logs first. Obtain/confirm recovery authority before repeating controlled cutover; never spawn a second poller or restore stale data as an availability shortcut. Do not reset AI quotas; rolling-window expiry is not authorization to consume requests.

No automatic relaunch task or system-wide service was installed. Temporary hosting remains an operational limitation for judging and does not resolve Mainnet-only entry eligibility.
