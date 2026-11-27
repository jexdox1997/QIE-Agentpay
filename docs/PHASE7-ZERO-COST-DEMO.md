# Phase 7 — Zero-cost public demo deployment

November 27, 2026, Africa/Lagos. **The official binary blocker is resolved. The restricted public demo is running, server security/smoke checks passed, and the operator reported the separate-browser wallet test passed during Phase 8.** Numerical browser-preview details were not supplied; no automated extension observation is claimed. The sections under “Earlier attempt” retain the historical download failure; they do not describe the current runtime. No hackathon submission publication is authorized yet.

## Current deployment — server checks passed

Temporary public signing origin:

**https://emission-soc-briefs-italiano.trycloudflare.com/wallet/**

This is the single account-free Quick Tunnel created for this phase. It is a temporary verification/demo link, not an approved hackathon submission URL. Do not publish it until the operator approves the completed acceptance results. Its availability depends on this computer and the running tunnel; restarting a Quick Tunnel can change its hostname.

| Current process | PID | Hidden launcher PID |
| --- | ---: | ---: |
| API, production mode, `127.0.0.1:3000` | **16700** | 13832 |
| Singleton local Telegram bot | **8060** | 12860 |
| Restricted gateway, `127.0.0.1:8787` | **17028** | 9636 |
| Cloudflare Quick Tunnel | **13936** | 7540 |

Exactly one Caddy and one cloudflared process were found, with one API and one polling bot. The old API 10496 and bot 13664 drained gracefully. Hardhat was untouched. API/bot each required one controlled restart. The stateless gateway transitioned from isolated testing to maintenance to its validated live configuration; no second tunnel was created.

### Official binary verification

The operator supplied complete original-named files in `.checkpoint/phase7-bin/manual/`. Before extraction or execution, fresh official GitHub metadata for the exact release tags was read and both full-file lengths/digests matched:

- Cloudflare `2026.11.2`: **55470800 bytes**, SHA-256 `555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113`.
- Caddy `v2.11.9` ZIP: **18384117 bytes**, SHA-256 `ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472`.

Only then was the ZIP inspected for unsafe extraction paths and expanded into a fresh workspace directory. Verified versions were executed. The retained incomplete downloads were never used. Digest comparison uses the official asset metadata over verified TLS; no third-party mirror or paid installer was involved. Caddy reported only a non-failing configuration-formatting warning.

### Security and cutover evidence

- Caddy validated the isolated, maintenance and live configurations.
- **17 isolated gateway security checks passed**, using disposable in-memory data. They covered HTTPS indication, internal/unknown/environment/database/log/recovery paths, authorization and forwarding-header stripping, origin validation, trusted-bot impersonation denial and rate limiting that cannot be bypassed by spoofed IP headers.
- The tunnel initially reached a maintenance-only gateway with **no API upstream**; public `/health` returned 503 while private/sensitive paths returned 404. The public API was opened only after cutover identity/readiness gates passed.
- Fresh post-drain backups were taken before API startup, without restoring or changing the authoritative paths:
  `backups/phase7-post-drain-2026-11-27T17-22-56-281Z/invoices.sqlite` and `ai-usage.sqlite`, with integrity/checksum verification.
- API production HTTPS enforcement is enabled, with proxy trust and authenticated internal-peer ranges limited to **127.0.0.1/32**. The gateway deletes public Authorization, Forwarded, X-Forwarded-For, X-Real-IP, CF-Connecting-IP and X-Forwarded-Host, then sets its validated HTTPS indication. Conservative shared loopback rate buckets remain; visitor headers are not used to expand quota.
- The gateway denies `/internal` and `/internal/*` before proxying. Only wallet/API/health/readiness paths are proxied. It has no filesystem-serving route; API static serving is restricted to the built wallet assets. No filesystem data, repository root, port 8545 or Inspector listener is tunneled.
- **47 public security/smoke assertions passed**. Environment/ledger/database/log/backup/recovery/Git paths and unknown routes were denied; public-origin validation, invalid input rejection, bot impersonation denial and HTTP-to-HTTPS spoof protection passed. Checked responses, HTML, JS and CSS contained no in-memory configured credential values. Security headers were present. This is bounded testing plus route review, not a proof against every conceivable future vulnerability.
- On any public security/smoke failure the operational test closes the exact tunnel process. No control was weakened to obtain a pass.

| Current acceptance gate | Result | Duration |
| --- | --- | ---: |
| Private health / readiness | **200 / 200** | 57 / 1580 ms |
| Private historical paid receipt proof | **200**, canonical paid | 7344 ms |
| Public health / readiness | **200 / 200** | 1020 / 4895 ms |
| Public network / invoice config | **200 / 200**, correct identity/origin | 5459 / 364 ms |
| Public historical paid receipt proof | **200**, canonical paid | 8144 ms |
| Public wallet HTML / JS / CSS | **200**, credentials absent | Passed |
| Bot authentication / webhook state | Valid / no webhook | Passed |
| Bot polling startup | Observed, no conflict | Passed |
| Deterministic `/help`, `/network`, `/ai_usage` | Passed, replies captured locally | Zero model calls |
| Generated signing links | Exact public HTTPS origin | Passed |

Verified identity remains chain **1983**, contract **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, start block **9943672**, two confirmations, with local experimental compatibility disabled. Runtime RPC5/RPC4 failover and canonical evidence protections remain intact.

### Bot, data and budget preservation

Bot traffic stays on **http://127.0.0.1:3000** with the existing server-side BOT_API_TOKEN; its public signing origin is the exact tunnel hostname. The existing `testnet-main` preflight does unauthenticated loopback reads, which production HTTPS enforcement would reject. The operational launcher therefore performs the **same existing Testnet invariant verifier using authenticated private reads**, then launches `dist/main.js`. HTTPS protection was not disabled and no application source was changed.

Database and AI ledger paths are unchanged. Both integrity checks passed after startup. All prior invoice, submission, authorization/security, notification/outbox and delivery-attempt rows were preserved, and the AI reservation rows matched the post-drain snapshot exactly. Before the pending browser check there were **4 invoices and 3 submitted records**, with one terminal sent notification. No valid invoice was prepared by automated security smoke tests; their POST cases were deliberately rejected.

The Gemini-free model remains **gemini-3.5-flash-lite**, 8000 ms timeout, 512 output tokens, zero retries, one/user minute, five/user day, ten/global day and the same dedicated ledger. **Four provider requests remain. No Gemini request was made during Phase 7.** Existing populated environment files were not edited; overrides apply to launched processes only. Private-key/seed variables were excluded from application environments. No billing, paid cloud resource, public blockchain transaction, signature or deployment was performed.

### Separate-browser/device wallet check — operator-reported pass

During Phase 8 the operator answered “Passed; I’ll provide details” to the question explicitly covering chain 1983, wallet/API balance agreement, bytecode verification and read-only fee preview. Five invoice records and the unchanged three submitted hashes are consistent with the additional unsigned preparation, not a payment. The live runtime and four-request AI allowance were preserved. Server-side checks do not substitute for this operator's real-browser report; numeric fee values/extension screenshots have not been independently observed. The completed manual procedure was:

1. In real Telegram, send the deterministic command once:

   `/invoice 0x745DEC0F5766fe154EFDeD735FC628023BF20863 0.001 60 Phase7 public preview`

   It consumes no Gemini request and creates only a fresh unsigned preparation for preview. A new preparation is expected to add one row without changing existing records.
2. Open its signing link in a separate browser/device with MetaMask. The origin must match this report exactly. Verify chain 1983, merchant, exact amount, description, expiry and contract. Connect the existing merchant wallet and compare wallet/API balances and bytecode verification.
3. Click **Preview transaction and fees (read only)**. Do not click Create invoice, Pay, Telegram alert authorization, or any signature/transaction approval. Report the link/ID and preview outcome without credentials.
4. After the operator replies, verify public readiness, persistent allowance and records again, then append actual browser results before requesting hackathon URL publication approval.

### Operational files and rollback

Ignored state/config/logs: `.checkpoint/phase7-state.json`, `phase7-Caddyfile.live`, `phase7-Caddyfile.maintenance`, `phase7-api-{stdout,stderr}.log`, `phase7-bot-{stdout,stderr}.log`, `phase7-gateway-{stdout,stderr}.log`, `phase7-tunnel-{stdout,stderr}.log`. The state file contains private database snapshots; never publish it. Public current results belong only in this sanitized report.

Immediate public-access shutdown, only if necessary:

```powershell
powershell.exe -NoProfile -File .checkpoint/phase7-close-tunnel.ps1
```

That helper checks the recorded tunnel PID/executable before stopping it. Leave API/bot and all data running if only public access must close. No new tunnel is authorized simply to bypass a failed security test.

For a controlled local-origin rollback, close the tunnel first; stop the exact gateway after checking its recorded PID/path; drain the known bot then API using private-console ownership checks:

```powershell
powershell.exe -NoProfile -File .checkpoint/phase7-console.ps1 -Role bot -Stop
powershell.exe -NoProfile -File .checkpoint/phase7-console.ps1 -Role api -Stop
```

Take fresh consistent backups of **current** data. The operational launcher supports `api --local` and `bot --local`, restoring localhost/development-mode origins while retaining the exact current database, ledger, Testnet identity and Gemini restrictions. Launch API first using hidden `Start-Process`, verify health/readiness/identity/receipt, then launch bot. Do not run the normal legacy `start:testnet` API command because it can select stale data. Do not reset quota or restore a pre-cutover database over newer records. The local-profile path is prepared but was not exercised by restarting the healthy demo. Private-console identity inspection succeeded without sending a signal.

This report and operational helpers remain uncommitted. HEAD remains the published `v0.7.0-ai-testnet-mvp` checkpoint. Public demo availability has no guarantee and remains dependent on the laptop/network/tunnel; do not describe this as production/Mainnet or an always-on cloud deployment.

## Earlier attempt — resolved download blocker

The following historical record describes the previous attempt, before the operator supplied complete files. At that time no tunnel existed and the old services had not yet restarted.

## Earlier attempt: preserved active runtime

| Component | State |
| --- | --- |
| Testnet API | PID **10496**, existing loopback runtime unchanged |
| Telegram bot | PID **13664**, existing polling runtime unchanged |
| Public gateway / tunnel | Not started |
| Public HTTPS URL | **Not issued** |
| Hardhat | Not started, stopped, reset or accessed |
| Gemini allowance | **4 requests remaining**, unchanged |
| Git checkpoint | `94b1a5ac8eaaea86157ac586ab8dfe6c0b96e217`, `v0.7.0-ai-testnet-mvp`; no further commit/push |

Read-only process inspection found the known API/bot and the unrelated environment Node host, with no competing application, Caddy or cloudflared process. No public listener, firewall rule or router port forwarding was created. The planned gateway is restricted to `127.0.0.1:8787`; no tunnel to port 3000 or 8545 was attempted.

Authoritative invoice database remains:

`apps/api/data/invoices-testnet-phase6d3-cutover-2026-11-27T09-22-16-912Z.sqlite`

Existing AI ledger remains:

`apps/bot/data/ai-usage.sqlite`

The known operational launch state was reviewed to retain those exact paths; no alternate/empty database was activated. No populated environment or existing backup/recovery file was changed. Gemini model, timeout, output cap, zero retries, free-tier confirmation and usage limits remain unchanged.

## Consistent backups and read-only preflight

New backup directory:

`backups/phase7-2026-11-27T14-27-12-108Z/`

- `invoices.sqlite`: online SQLite backup, checksum manifest and supported-schema/integrity verification passed.
- `ai-usage.sqlite`: online SQLite backup, integrity passed and historical/current reservation rows matched the active ledger exactly in a later read-only comparison; checksum manifest saved.

Final verification completed at **15:39:20 WAT**, November 27:

| Read-only gate | HTTP / result | Duration |
| --- | --- | ---: |
| Local health | **200** | 74 ms |
| Local readiness | **200** | 12496 ms |
| Network identity | **200**, chain **1983** | 2236 ms |
| Contract configuration | **200** | 4 ms |
| Historical paid invoice and canonical receipt proof | **200**, verified paid | 19421 ms |
| Invoice integrity | **ok** | — |
| AI ledger integrity | **ok** | — |
| Persisted rolling-window allowance | **4** | — |
| Invoice / submitted transaction count | **4 / 3**, unchanged | — |

Verified contract: **0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4**, deployment block **9943672**, minimum two confirmations, experimental Hardhat compatibility disabled. Existing managed-provider verification and paid-invoice receipt validation were retained. RPC latency remains material; the successful final receipt check was close to the existing operation deadline. No deadline was increased to hide this.

## Official binary selection and blocker

Official documentation was checked at execution time:

- [Cloudflare Windows downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) links to the official `cloudflare/cloudflared` releases.
- [Caddy installation guide](https://caddyserver.com/docs/install) identifies `caddyserver/caddy` release assets and the official Caddy download endpoint.
- [Cloudflare Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) describes temporary account/domain-free URLs and their availability limitations.

The official GitHub release API selected these Windows amd64 assets and published digests:

| Asset | Expected size | Official SHA-256 |
| --- | ---: | --- |
| Cloudflare `2026.11.2`, `cloudflared-windows-amd64.exe` | 55470800 bytes | `555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113` |
| Caddy `2.11.9`, `caddy_2.11.9_windows_amd64.zip` | 18384117 bytes | `ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472` |

Bounded Node/native HTTP transfers from official GitHub release assets timed out before completion. Native transfers retained only **6732992 bytes** of cloudflared and **6090752 bytes** of the Caddy ZIP. A bounded request to Caddy's official download API returned HTTP 200 but only **21457 bytes** before its 30-second deadline. A bounded official-CDN range attempt also failed before any complete verified chunk. TLS certificate verification was never disabled; unofficial mirrors, package wrappers and paid services were not used.

The exact network/transport cause remains unconfirmed. Successful metadata/header requests do not prove a large asset body can be downloaded. Incomplete files cannot satisfy the official digest gate, so **no downloaded executable was run and no archive was extracted**. Partial files are preserved under `.checkpoint/phase7-bin/` with `.download-incomplete` suffixes to avoid accidental execution. No supply-chain verification success is claimed.

## Gateway and controlled-restart preparation

An ignored candidate Caddy configuration and isolated in-memory gateway security harness were prepared from the approved plan. Planned tests cover missing/HTTP protocol rejection, internal/unknown/sensitive paths, public authorization/header stripping, cross-origin rejection, inability to impersonate the trusted bot and resistance to forwarded-IP rate-limit bypass. **These gateway tests were not executed**, because the verified Caddy binary is unavailable. No gateway security-pass marker was created; production launch helpers require it and a captured HTTPS origin before cutover.

The existing detached API and bot have no Windows console available for Ctrl+C. A targeted shutdown rehearsal on a disposable Node process succeeded using a briefly enabled loopback-only Inspector, PID identity verification and its registered SIGTERM handler. The disposable process and Inspector exited; no application process was signaled or force-killed. This provides a reviewed drain path if deployment resumes. New launchers are prepared to use hidden private consoles. No debug port was exposed through a tunnel.

The remaining sequence is unchanged: verify official binaries, run local gateway security checks, bootstrap one tunnel behind a fail-closed maintenance gateway, capture its exact origin, gracefully drain bot then API, take fresh post-drain backups, restart API with that origin and the current database, verify private readiness/receipt proof, activate the restricted gateway, verify public security and then start one bot with private loopback API traffic and the public signing origin. Preserve exact usage paths and counters. Close the tunnel immediately if a security check fails.

## Unblock without changing security controls

If the operator's browser can download the official assets, save them at these new ignored paths (do not replace a database or delete a partial download):

```text
.checkpoint/phase7-bin/manual/cloudflared.exe
.checkpoint/phase7-bin/manual/caddy.zip
```

Official release pages:

- [Cloudflare 2026.11.2](https://github.com/cloudflare/cloudflared/releases/tag/2026.11.2): choose `cloudflared-windows-amd64.exe`.
- [Caddy v2.11.9](https://github.com/caddyserver/caddy/releases/tag/v2.11.9): choose `caddy_2.11.9_windows_amd64.zip`.

Do not execute the downloads. Their full-file sizes and exact official SHA-256 digests above must be verified before extraction or execution. After successful verification, continue the existing authorized plan; do not create multiple Quick Tunnels to troubleshoot a failed security boundary. No paid account, billing or additional model request is needed.

## Pending verification and rollback

Pending: gateway configuration validation and isolated security tests; loopback production proxy/origin enforcement; tunnel creation; controlled application cutover; public health/readiness/contract/receipt and signing-link checks; public secrets/private-path denial; and a real separate-browser/device wallet connection and read-only preview. The operator has confirmed willingness to perform that browser test when a safe public URL exists. No browser/device pass is inferred from HTTP reads or synthetic wallet providers.

No rollback is necessary now: original services and current data were never replaced. If later cutover fails, first close only the known tunnel/gateway processes, preserve current invoice/AI files and backups, and restore the reviewed local-origin service profile with the **current** database and ledger. Never reset quota, restore stale data over new records or restart Hardhat as recovery. Do not publish the temporary URL in the hackathon submission before the operator approves the completed security/smoke-test report.

No paid resource, Gemini request, wallet approval/signing, public blockchain transaction, contract deployment, Mainnet action, Git commit or push occurred during this phase. This report is uncommitted. Existing services and data remain available while the official-download blocker is resolved.
