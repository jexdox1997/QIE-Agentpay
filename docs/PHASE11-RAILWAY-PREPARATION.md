# Phase 11 — Railway preparation

Linux validation now has a proposed manual GitHub Actions route: [Phase 11.3](PHASE11.3-LINUX-VALIDATION.md). It avoids installing or rebooting this Windows computer. The workflow has not been published or executed; Linux acceptance remains pending.

Follow-up: the supervisor shutdown and stale polling lease findings were corrected in [Phase 11.2](PHASE11.2-RAILWAY-RECOVERY.md). The current lifecycle budgets are a 35-second graceful drain plus up to 2 seconds for forced-child reaping, a 130-second lease wait (maximum 27 attempts, 5 seconds apart), a 240-second worker startup envelope and a 360-second Railway deployment health window. RPC and Gemini timeouts are unchanged. Linux container/memory validation remains mandatory before deployment.

Prepared November 28, 2026. Target migration: Monday, November 30, 2026 (Africa/Lagos). **Preparation only: no Railway deployment, live restart, transaction, model generation, database migration, commit or push performed.** Preserve `v1.0.0-mainnet` as the rollback source checkpoint.

## Architecture and changes

One Railway service, one replica, one persistent volume at `/data`. A dependency-free Node gateway/supervisor binds Railway's injected `PORT` on `0.0.0.0`. The existing Mainnet API remains private at `127.0.0.1:3001`; it serves the existing wallet build. A separate child process runs the Telegram bot, event scanner and durable payment notifier. Bot-to-API traffic never crosses the public gateway. Existing local, Testnet and Mainnet entry points remain available.

`Dockerfile` uses three build stages and a Node 24 Debian slim runtime. Only API/bot production dependencies, compiled applications, wallet assets, the public Mainnet deployment manifest and deployment helpers enter the final image. No Hardhat, compiler, deployment signer, environment files or databases belong in the build context. `.dockerignore` uses an allowlist. Node's built-in SQLite avoids native database package compilation. Runtime directory layout preserves API wallet-static resolution.

Railway mounts volumes as root. The entry point checks the Linux mount, refuses symlinks, adjusts only the two named SQLite files and their WAL/SHM companions, then drops to UID/GID 1000. It never recursively changes uploaded directories. Directories are mode 0700 and files 0600. Startup refuses less than 32 MiB free space. No automatic record deletion is introduced.

Maintenance is the default: no API, polling, event scanning or model requests start. `/health` reports maintenance; `/ready` remains unavailable. Active startup requires explicit migration handover, existing volume files, Mainnet profile verification, API readiness and a bot launch signal. Child exit terminates the combined service. Shutdown drains the bot before the API, with a 35-second final deadline and Railway drain allowance of 60 seconds. There is no automatic message resend or blockchain transaction submission.

## Public boundary

Only wallet assets, health/readiness and known API path families are proxied; `/internal`, encoded/ambiguous paths, environment files, databases and recovery files are denied. Unknown API routes are still rejected by Express. Public Authorization, cookies and forwarded client identifiers are stripped. Only gateway-generated HTTPS metadata reaches the API. Incoming host must match the configured signing origin, and Railway's edge must report HTTPS. The Railway healthcheck hostname is accepted only for exact GET `/health`.

The API trusts only loopback proxy and internal peers. Existing CORS, merchant signature authorization, bytecode/receipt verification, RPC limits, timeouts and route limits remain intact. Public callers share the loopback rate bucket; this is conservative but reduces capacity. No arbitrary forwarded IP is trusted. Do not add a TCP proxy, expose port 3001, enable replicas, or enable experimental compatibility flags.

## Environment checklist

Use `deploy/railway/environment.example` as a **template**, not a populated file to commit. Enter credentials privately in Railway variables. Never upload contracts signer environment files.

| Setting | Required value/action |
|---|---|
| `PORT` | Railway injected; gateway only, never set to 3001 |
| `PUBLIC_WEB_ORIGIN` | Exact generated Railway HTTPS origin, no path |
| `RAILWAY_MAINTENANCE` | `true` during preparation/import; `false` only after approved handover |
| `RAILWAY_POLLING_ENABLED`, `RAILWAY_HANDOVER_CONFIRMED` | Default `false`; both `true` only after old polling is drained |
| `QIE_MAINNET_RUNTIME_ENABLED` | `true` for approved Mainnet runtime |
| `CHAIN_ID`, `EXPECTED_CHAIN_ID` | `1990` |
| `INVOICE_DB_PATH` | `/data/invoices-mainnet.sqlite` |
| `AI_USAGE_DB_PATH` | `/data/ai-usage.sqlite` |
| `QIE_RPC_URL` | Official RPC1; existing canonical failover includes RPC5 |
| `INVOICE_CONFIRMATIONS` | At least 3 |
| `BOT_API_TOKEN` | Existing strong shared server token; never public/browser |
| `TELEGRAM_BOT_TOKEN` | Existing bot credential; bot child only |
| `AI_API_KEY` | Existing Gemini key; bot child only |
| Gemini settings | Copy existing working provider/model/timeout/token/quota configuration exactly; template records current values |
| AI usage limits | User 1/minute, 5/day; global 10/day; retries 0; Gemini free-tier confirmation true |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `60` |

Supervisor forces API private host/port, internal API URL, public signing origin, persistent paths, deployment record location and loopback trust. API child does not receive Telegram or Gemini credentials. **No private key, mnemonic, deployment/funding authorization or local compatibility flag may be enabled in cloud variables.**

Mainnet contract remains `0xD3bE17242Db474B165E493A33f61cD4FFB674D92`, start block 12230713. No contract changes are needed.

## Database preservation and migration

Authoritative sources (do not initialize replacements):

- Mainnet: `apps/api/data/invoices-mainnet.sqlite`.
- AI accounting: `apps/bot/data/ai-usage.sqlite`.
- Testnet remains local at its existing cutover database path. Do not upload it as Mainnet.

Use existing `storage-cli.js backup/verify/restore` for invoice snapshots, including their verification manifests. Use `deploy/railway/ledger-backup.mjs SOURCE NEW_DESTINATION` for a SQLite-consistent AI copy with SHA-256 sidecar. The ledger helper opens its source read-only, includes committed WAL contents, verifies integrity and schema identity, preserves salt/reservations, and refuses destination overwrite. It is also the safe ledger restore-copy helper: retain the original verified backup, check its sidecar hash first, and copy to a **new** destination.

Both backups are independently SQLite-consistent. A coordinated pair requires all writers to be drained first. Do not copy a running `.sqlite` file with ordinary filesystem copy, omit uncheckpointed WAL, initialize an empty ledger, or edit usage counters. Authorized test allowance remains **four**; rolling-window availability may naturally change and is not permission to consume more.

Future approved PowerShell backup commands (compiled paths below are from the approved release, never an old Testnet-only storage module):

```powershell
# ONLY after a separately approved, verified graceful API/bot drain.
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $PWD "backups/railway-$stamp"
New-Item -ItemType Directory -Path $backupDir
node .checkpoint/phase104-release/apps/api/dist/storage-cli.js backup --source apps/api/data/invoices-mainnet.sqlite --destination "$backupDir/invoices-mainnet.sqlite"
node .checkpoint/phase104-release/apps/api/dist/storage-cli.js verify --source "$backupDir/invoices-mainnet.sqlite"
node deploy/railway/ledger-backup.mjs apps/bot/data/ai-usage.sqlite "$backupDir/ai-usage.sqlite"
Get-FileHash "$backupDir/ai-usage.sqlite" -Algorithm SHA256
```

Protect backup directories with owner-only ACLs and retain multiple verified off-volume copies. Never publish snapshot contents, salt, grants, chat identifiers or signed authorization records. The 0.5 GB volume must retain working WAL space; avoid accumulating full snapshots there.

Existing startup migrations are additive. Rehearse **the exact image** on disposable copies before migration. Record integrity, schema versions, invoice states, transaction hints, authorization grants, sent/ambiguous notification attempts, outbox leases, event cursors and AI reservation digests before/after. Do not replay sent/ambiguous Telegram attempts. A preexisting worker lease can delay startup after a crash; wait for safe expiry rather than clearing ownership manually. The SQLite lease coordinates only workers using the same database: it cannot fence the old local database against a cloud copy.

## Monday migration checklist — separate approval required

1. Confirm budget/account eligibility, existing project ID, no auto-deploy trigger, one replica and volume capacity. Do not create a second project or paid plan.
2. First verify the Phase 11.2 shutdown and lease-recovery regressions, then build and run the exact proposed image on Linux/Docker with **disposable** volume copies. Validate non-root permissions, mount enforcement, health transitions, Mainnet readiness, normal/forced shutdown, simultaneous startup, stale lease expiry and memory below 512 MB. Linux testing is still an outstanding gate; installing WSL/Docker or rebooting the live computer needs separate approval.
3. In the existing Railway project, attach the single 0.5 GB volume at `/data`; configure maintenance on, polling off, HTTPS origin and private secret variables. Deploy only after approval.
4. Check maintenance public boundary and private-route denial before adding data. Railway healthchecks test deployment startup, not continuous availability.
5. Freeze changes; gracefully stop/drain the old bot, notifier and API with explicit approval. Check Telegram webhook is absent and no second local/cloud poller exists. Preserve the old configuration, binaries, databases, tunnel and recovery files.
6. Take and verify the coordinated backups above. Upload new copies and verification sidecars using Railway's private volume tooling; do not create public upload/download routes.
7. Example future CLI: `railway link` (select the existing project/service), then `railway volume files --volume VOLUME_ID upload LOCAL_FILE /REMOTE_FILE`. Verify CLI paths/version using `railway volume files --help`; default no-overwrite behavior must remain. Upload both databases and invoice verification manifest privately. Never log file contents.
8. Recheck remote SHA-256/integrity and logical before/after preservation, correct chain/contract, existing paid invoice and sent outbox state. Keep maintenance enabled until all pass.
9. Enable handover and polling flags, disable maintenance. Wait for API readiness before bot launch; confirm exactly one poller and lease owner. Do not send an AI prompt. Do not authorize any blockchain transaction as part of deployment.
10. Verify public `/health`, `/ready`, `/api/network`, historical paid invoice receipt, wallet page, balance and read-only fee preview. Check `/internal`, secrets, DB paths, logs and traversal return denial. Use deterministic Telegram `/help`, `/ai_usage` and status commands only. Confirm signing links use the exact Railway origin.
11. Observe CPU/RAM, volume growth, usage-credit consumption and sanitized errors during judging. Retain the local recovery environment offline, not polling concurrently.

Rollback: disable/drain cloud polling and API first. Back up the latest **cloud** database/ledger before any rollback. If cloud processed data, import its newest consistent pair to new local paths and verify logical preservation before starting the local bot/API. Never restore stale pre-cutover data over a database containing new payments, alerts or AI reservations. Preserve ambiguous notification states for operator reconciliation. Restore the prior public origin and tunnel only after singleton checks; reverify historical receipt/readiness. No blockchain rollback exists or is attempted.

## Connectivity without AI generation

`node deploy/railway/connectivity.mjs` is an explicit operator diagnostic in the built image. It checks Telegram `getMe` and `getWebhookInfo` (never `getUpdates`), Gemini models metadata via key header (never completions/generateContent), and both official Mainnet endpoints against chain/genesis, deployment receipt/block and runtime bytecode. Failures are sanitized. It does not reserve AI usage or send Telegram messages. Do not run with shell tracing; Telegram's authenticated URL contains a token in memory. Automated tests must mock HTTP; no live Gemini request is needed for preparation.

## Resources and cost feasibility

Railway Free provides a $1 monthly usage credit, 512 MB RAM/1 vCPU ceiling and one 0.5 GB volume. Credit is a budget, not free always-on capacity. Outbound Telegram polling prevents useful sleep. See [Free plan](https://docs.railway.com/pricing/free-plan).

Current published rates are RAM $10/GB/month, CPU $20/vCPU/month, egress $0.05/GB and volume $0.15/GB/month. [Pricing](https://docs.railway.com/pricing/plans). At assumed average 0.20–0.30 GB RAM, 0.01 vCPU and a 0.5 GB volume, estimated continuous monthly cost is **$2.275–$3.275 plus egress**. This is an estimate, not measured billing. $1 covers roughly **9–13 days** at that steady usage, less if CPU/traffic rises. A two-day judging window could fit a fresh credit balance; verify remaining credit first. Do not enable billing or purchase an upgrade.

Measured local Windows Mainnet working sets during preparation: API approximately 86 MiB, bot 85 MiB. Supervisor plus Linux/native overhead and peak requests are additional. Configured V8 old-space limits: gateway 32 MiB, API 128 MiB, bot 96 MiB. These are **not RSS caps**. Plan for roughly 200–350 MiB aggregate, and measure actual cgroup peak under load before approval. Container memory, image build, OOM recovery and Linux volume permissions are not verified on this Windows host because Docker is unavailable.

## Validation and remaining gates

Final automated results: **572 passing tests** — contracts 87, API 165, bot 109, wallet 199, Railway helpers 12. All four application typechecks and builds passed. API/bot/wallet outputs were isolated under `.checkpoint/railway-build`; the live release was not rebuilt. Contract interface export produced no tracked contract/ABI content change. Initial sandbox execution failed in Node `os.userInfo` before tests; rerunning under the normal Windows execution identity passed. Hardhat reports its existing `network.connect()` deprecation warning.

Credential scan: zero findings in eligible source/proposed files and 290 historical blobs; zero sensitive file paths, ignored-file failures or staged files. Independent protected Mainnet signer-value comparison found zero matches across all 208 eligible files, without printing values. No files were staged. The stale untracked `docs/GIT-CHECKPOINT.md` remains excluded from this proposal.

Preservation verification: all 53 live release fingerprints unchanged; Mainnet and Testnet critical records and the complete AI ledger match the pre-preparation baseline; integrity is `ok` for all three databases. Existing API/bot/gateway/tunnel process IDs remain alive. Local Mainnet `/health` and `/ready` returned HTTP 200. Public tunnel probes failed at the transport layer (`TypeError`) in both restricted and normal execution contexts; public availability is **not verified** and remains a separate operational blocker. No tunnel recovery or service restart was attempted under this preparation-only authorization.

See final validation results below. New automated coverage checks safe default maintenance, explicit activation, invalid origin/port, forbidden secrets/chain/path settings, public route restrictions, header stripping and isolated WAL-consistent AI ledger backup with overwrite refusal. Existing API/bot/web/contracts suites provide receipt, outbox, RPC failover, merchant signing and payment regressions.

Outstanding: Linux Docker smoke/load test; real Railway edge/header and private volume-import validation; remaining account credit; single-host failure/credit exhaustion; safe manual cross-database polling handover; operational off-volume backups. There is no continuous readiness monitor or exactly-once Telegram guarantee. Existing ambiguous-delivery reconciliation remains mandatory. This preparation does not promise a month of free uptime or constitute deployment approval.

Official operational references: [volumes](https://docs.railway.com/volumes), [healthchecks](https://docs.railway.com/deployments/healthchecks), [ingress headers](https://docs.railway.com/networking/public-networking/specs-and-limits), [volume CLI](https://docs.railway.com/cli/volume), [graceful deployment](https://docs.railway.com/deployments/deployment-actions), [configuration schema](https://railway.com/railway.schema.json).


