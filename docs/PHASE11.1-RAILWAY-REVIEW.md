# Phase 11.1 — final Railway review

Historical review: targeted findings R01 and R02 are corrected by [Phase 11.2](PHASE11.2-RAILWAY-RECOVERY.md). The original findings and evidence below remain for traceability; Linux container/memory validation and migration approval are still outstanding.

Review date: November 28, 2026, Africa/Lagos. Target: Monday, November 30.

**Decision: NO-GO for active Railway cutover.** A preparation-only checkpoint can be reviewed, but must explicitly carry the unresolved gates below. No deployment, installation, live restart, transaction, model generation or database migration was performed. Application code was reviewed without changing its behavior during this phase.

## Exact checkpoint proposal

At review start Git contained 16 changed/untracked paths: 15 Railway candidate files and the stale `docs/GIT-CHECKPOINT.md`. The stale file is not part of this proposal. Adding this review produces **16 proposed files**:

| File | Review result |
|---|---|
| `.dockerignore` | Allowlisted build context; secrets, databases, logs, recovery files and existing build outputs excluded. Static review only; Docker context behavior still needs an actual build. |
| `Dockerfile` | Multi-stage Node 24 builds, pruned API/bot dependencies, shared API source/dependencies available to wallet bundling, correct runtime directory layout. Floating image tag is a reproducibility limitation; pin a verified digest after Linux testing. |
| `railway.json` | One replica, required `/data`, injected PORT routing, `/health`, 180-second deployment gate, bounded restart policy, 60-second draining allowance. Fields checked against official schema. |
| `apps/bot/src/worker.ts` | Optional launch callback; existing behavior unchanged when omitted. No signing or model configuration changes. |
| `apps/bot/src/railway-main.ts` | Explicit handover flags, private API, Mainnet identity and origin verification, database-backed polling lease. Crash recovery limitation R02 below. |
| `deploy/railway/start.mjs` | Correct public/private port separation, volume checks, privilege drop and child startup ordering. Shutdown defect R01 below. |
| `deploy/railway/profile.mjs` | Safe maintenance defaults, fixed Mainnet database paths, explicit activation, blocked signing secrets, public HTTPS origin and stripped forwarded identity. Shared public rate bucket is deliberate. |
| `deploy/railway/profile.test.mjs` | Safe defaults, configuration rejection, route allowlist and header stripping covered. Does not exercise real proxy sockets. |
| `deploy/railway/docker.test.mjs` | Docker/Railway configuration assertions only; not an image or memory test. |
| `deploy/railway/connectivity.mjs` | Telegram metadata, Gemini model listing and pinned Mainnet deployment checks; no generation or polling. Collected latest heads are not compared and block progression is not tested: use runtime verified readiness plus independent canonical/common-block checks for the migration gate. |
| `deploy/railway/connectivity.test.mjs` | Mocked metadata calls and webhook rejection covered. Full successful Mainnet proof path still needs stronger mocked coverage. |
| `deploy/railway/ledger-backup.mjs` | Read-only SQLite backup includes committed WAL data, new destinations only, integrity and checksum; no-clobber publication. A failed sidecar write can leave an unverified destination: preserve it for inspection and retry to another new path, never treat it as a verified backup. |
| `deploy/railway/ledger-backup.test.mjs` | Disposable WAL fixture, reservation/salt preservation and overwrite refusal pass. No live data used. |
| `deploy/railway/environment.example` | Unpopulated dashboard template; Gemini free-tier limits preserved; no signing credentials. Copy exact active settings privately rather than sourcing a populated file into Git. |
| `docs/PHASE11-RAILWAY-PREPARATION.md` | Migration and rollback design generally sound; readiness claims must be read with the open findings in this review. |
| `docs/PHASE11.1-RAILWAY-REVIEW.md` | This decision, evidence and exact manifest. |

Proposed commit message: `feat: prepare single-service Railway Mainnet deployment`.

No staging, commit, tag or push is approved or performed here. Do not use `git add .`. Exclude `docs/GIT-CHECKPOINT.md`, populated environment files, private credentials, databases/WAL/SHM, AI ledgers, backups, logs, generated outputs and all `.checkpoint` files. Preserve HEAD and `v1.0.0-mainnet` at `225e7e3d3b033b2d6cd554af2598bded0ca84421`.

## Blocking findings

### R01 — child-failure shutdown can skip graceful API shutdown

`halt()` always attaches an `exit` listener to the bot before stopping the API. When the bot's own `exit` handler called `halt()`, that exit event has already occurred. The new listener cannot fire, so the API can remain running until the supervisor's 35-second SIGKILL deadline. The same dead-child state can occur when the API fails after the bot has exited. This fails the intended graceful shutdown guarantee; it does not demonstrate database corruption, but must be corrected before cutover.

Recommended correction: inspect child exit/signal state; stop the API immediately when the bot is already terminated, otherwise drain the bot and then the API. Exit promptly when both are reaped. Add process-level tests for bot-first failure, API-first failure, failed spawn, signals during startup, normal drain and forced deadline. Existing string/config tests do not cover this.

### R02 — stale polling leases have no bounded startup wait

The lease lasts 120 seconds. `runBot(..., true)` attempts acquire once and exits if ownership is unavailable. The supervisor allows only 45 seconds for the worker launch signal and Railway only three restart attempts. There is no implemented safe-expiry wait, although the preparation guide advises waiting. A crash or imported lease may consume restart attempts before expiry; recovery is not guaranteed.

Recommended correction: wait within a documented bounded startup budget only for an explicitly unowned lease, without launching Telegram polling or notification processing. Preserve lease fencing and avoid retrying ambiguous Telegram calls. Align the supervisor and Railway health deadlines. Add simulated-clock crash/lease-expiry tests. Never delete or reset a live lease to make startup pass.

### R03 — no usable Linux container environment verified

No Docker or Podman executable was found on PATH, Docker Desktop at its normal location, or matching service/install directory. Windows has `wsl.exe`, but listing distributions returned the installer/usage stub with exit code 1 and no usable distribution. No software was installed or started.

Therefore image build, runtime SQLite support, non-root volume ownership, signals, HTTP proxy integration, real cgroup memory peak and OOM behavior remain unverified. Require an approved Linux/Docker testing environment, or a separately approved remote isolated test environment. Do not describe the container as tested because TypeScript builds pass on Windows.

### R04 — free-credit capacity and remaining balance

Current Railway account credit was not inspected or changed. Confirm enough balance for the judging window before cutover. No paid fallback is authorized. Continuous Telegram polling makes sleeping an ineffective savings strategy. Credit exhaustion is an availability risk, not an application recovery mechanism.

## Memory and safe optimizations

Read-only Windows process measurement during this review:

| Process | Current RSS | Historical peak working set |
|---|---:|---:|
| Mainnet API PID 16820 | 86.6 MiB | 94.6 MiB |
| Mainnet bot PID 16492 | 85.2 MiB | 90.8 MiB |
| Combined API + bot | 171.8 MiB | Sum of individual peaks 185.4 MiB; not a simultaneous aggregate measurement |

These are existing Windows processes without the new Railway heap settings. They exclude the proposed gateway, Linux libraries, page cache, SQLite WAL and cgroup accounting. **They do not verify operation within 512 MB.** Earlier 200–350 MiB total is a planning estimate only. Old-space limits (32/128/96 MiB) are not RSS limits. CPU utilization under Railway load is also unmeasured.

Keep the existing three small processes rather than adding Caddy, cloudflared or a development server to Railway. Keep production dependency pruning, no build tools in runtime, one replica, bounded concurrency and controlled backup retention. Do not lower heaps, RPC deadlines, receipt verification or AI budgets speculatively. If Linux load measurements require changes, first reduce demonstrated unnecessary allocation/concurrency and retest legitimate signing previews and monitoring. Combining API and bot into one Node process would be an architectural change and is not proposed for the deadline.

At published rates and assumptions in Phase 11, estimated continuous cost is $2.275–$3.275/month plus egress, or approximately $0.15–$0.22 for two days. Actual CPU/RAM and remaining credit may differ. No promise of a full month within $1 is made. [Railway pricing](https://docs.railway.com/pricing/plans), [Free plan](https://docs.railway.com/pricing/free-plan).

## Cloudflare diagnosis and recovery options

Read-only probes at approximately 19:27 Africa/Lagos:

- Cloudflared PID 12884 and Caddy PID 18532 remain running; API and bot remain running with their original process start times.
- Current public hostname `edinburgh-annie-vector-upcoming.trycloudflare.com` fails DNS lookup with `ENOTFOUND`; public health cannot connect.
- The last 250 tunnel log lines contain 83 `Unauthorized: Tunnel not found` registration errors, including errors around 19:25–19:26 local time. No successful registrations occur in that tail.
- Loopback API `/health` and `/ready`: HTTP 200.
- Restricted loopback gateway `/api/network`: HTTP 200, chain 1990.
- Historical accepted invoice status: HTTP 200, `paid`, chain 1990, approximately 3.9 seconds.
- Gateway `/internal/notifications`, `/.env`, `/data/invoices-mainnet.sqlite`, and `/.checkpoint/phase104-state.json`: HTTP 404.

Confirmed fault is the external Quick Tunnel registration/DNS path, not a dead API or an invoice receipt verification failure. Why Cloudflare removed/rejected the temporary registration internally is unknown; do not label it a proven expiry policy or local credential failure.

No documented read-only method restores that retired hostname. The running connector is already retrying unsuccessfully. A replacement Quick Tunnel can target the existing gateway without first restarting API/bot, but its hostname changes. The API and bot load signing origin at startup; making the new URL consistent requires an explicitly approved coordinated origin update and controlled restart (or a separately designed stable-hostname arrangement). Do not expose an inconsistent replacement as a working signing demo. No new tunnel was created and no existing process was stopped.

Quick Tunnels have no uptime guarantee and change hostname when recreated. [Official Cloudflare documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

## Monday procedure review

Keep maintenance enabled and polling disabled while importing into the persistent volume. A maintenance HTTP 200 is not active readiness. Railway deployment healthchecks do not continuously monitor the service. [Railway healthchecks](https://docs.railway.com/deployments/healthchecks).

Before Monday cutover, resolve R01/R02 and complete R03 on disposable copies. Confirm no automatic GitHub deployment trigger can deploy the proposed checkpoint. Rehearse private volume transfer and verify server-side SHA-256 plus logical content, not just filenames. The local process should remain authoritative until the approved drain; only after that drain take the final coordinated invoice/ledger snapshot.

Do not use copies taken before the final local drain for cutover. A cloud SQLite lease cannot fence a still-running local bot using another database. Require explicit evidence that the old poller is stopped before enabling the new one. Preserve sent/ambiguous outbox states, salt and all usage reservations. Confirm the lease and historical paid receipt after cloud readiness; deterministic Telegram tests consume no AI allowance.

Rollback must first stop cloud writers, preserve and export the latest cloud pair, and use new verified local destination paths if any cloud activity occurred. Never overwrite local source databases or restore stale notification/AI state. Do not start both bots during rollback. Retain old binaries/configuration and backups. Blockchain state is read-only throughout infrastructure migration; invoice/payment testing requires separate signing approval.

## Validation and preservation

Fresh review run: **12/12 Railway helper tests passed**. No application source changed during this review; the prior Phase 11 results remain **560 existing tests plus 12 helper tests**, with all four application typechecks/builds passing. The 572 aggregate is the previous full run plus this repeated helper run, not a newly repeated entire suite.

Read-only preservation check passed again: all 53 active runtime fingerprints unchanged; Mainnet/Testnet critical record digests and the complete AI ledger unchanged; integrity `ok` for all three databases. Authorized Gemini test allowance remains four; no requests were consumed and no counters were reset. Existing backups/recovery files remain intact. Current working tree contains only the proposed preparation changes plus excluded stale documentation; HEAD/tag remain unchanged.

Fresh review scan reports zero credential findings across 209 eligible files and 305 historical blobs, zero sensitive file paths and zero ignore-rule failures; the index remains empty. The private Mainnet signer comparison also reports zero matches without exposing values. These eligible files include the excluded stale checkpoint document; they are broader than the 16-file proposed manifest. Credential and sensitive-path checks must be rerun on the exact approved staged contents before any future commit. No populated environment or database belongs in either the checkpoint or Docker context.

## Recommended approvals in order

1. Approve targeted R01/R02 corrections and process-level regression tests; no live restart required for those source changes.
2. Approve a Linux container test environment (installation only if needed); measure the full container under the 512 MB/1 vCPU limit with disposable data and no model generation or transactions.
3. Separately authorize public demo recovery if needed before Railway migration; allow only the minimum origin update and graceful API/bot restart after verified backups.
4. Review the final exact checkpoint, rerun scans and approve Git publication with Railway auto-deploy disabled.
5. Authorize Monday migration only after credit, backup/import, singleton and rollback gates pass.
