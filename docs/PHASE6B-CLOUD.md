# Phase 6B — Cloud configuration and persistent storage

Prepared 26 November 2026. Baseline: Testnet MVP commit `96b86ec305f2941b7420a31a4d594f74029a235b`, with the uncommitted Phase 6A protections preserved. **No Render service, paid resource, deployment, public transaction, service restart, commit or push was performed.** Existing databases and populated environment files were not changed. Backup/restore tests used disposable databases only.

## Implementation status

| Area | Implemented |
|---|---|
| Cloud API | Separate `start:cloud` entry point; production-only validated environment; Render PORT, `0.0.0.0`, Testnet identity/code/receipt startup verification and official RPC 4/5 startup selection |
| Cloud bot | Separate `start:cloud`; verifies API readiness, chain/contract and public origin; explicit polling activation gate and persisted singleton lease |
| Signing links | PUBLIC_WEB_ORIGIN is independent of API_BASE_URL; both invoice and payment links use the public HTTPS origin |
| Persistence | Absolute SQLite path beneath a verified Linux mount; refusal to create an accidental empty database; additive schema compatibility |
| Backups | SQLite online backup API, committed WAL inclusion, integrity/schema/constraint verification, checksums and logical content fingerprints |
| Restore | Verify first, restore to a new path only, preserve grant/hint/notification/protection/lease records; never overwrite an existing file or sidecar |
| Render configuration | API + web service, separate singleton worker, API-only persistent disk, secret references, auto-deploy disabled, maintenance/polling defaults fail closed |
| Readiness | Cached/coalesced, bounded DB/chain/code probe; separate constant-time liveness; safe maintenance bootstrap |
| Verification | Automated checks plus an isolated clean-source dependency/build exercise; actual Linux execution remains unverified |

Local `dev:local` and Testnet `dev:testnet` / `start:testnet` entry points remain available and retain their pinned local configuration. The bot's original `main.ts` now delegates to a reusable worker while preserving local dotenv loading and local polling behavior. Cloud entry points do **not** load `.env` files.

The cloud API is pinned to **chain 1983**, contract **`0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`**, start block **9943672**, at least two confirmations and the existing compiled runtime hash. It rejects contradictory network/address settings, private-key/mnemonic material and enabled deployment/funding/local-compatibility flags. The API also rejects Telegram credentials: only the worker should receive those. No deployment wallet belongs in either service.

## Files added or updated for Phase 6B

- Root `.gitignore`: exclude backup manifests and partially written SQLite backups.
- `render.yaml`: prepared two-service Blueprint. It uses JSON syntax, which is valid YAML, allowing dependency-free local structure checks.
- `scripts/cloud-build.mjs`: role-specific locked installs/typechecks/builds from repository root; child build processes receive no token/password/private-key environment variables; no shell interpolation or deployment hook.
- API `cloud.env.example`, `src/cloud-profile.ts`, `src/cloud-server.ts`, `src/readiness.ts`, `src/storage.ts`, `src/storage-cli.ts`, `test/cloud.test.ts` and package commands.
- API `config.ts`, `security.ts`, `app.ts`, `server.ts`, invoice routes/service/store: integrate Phase 6A controls, scoped private service traffic, health/readiness/maintenance, public origin metadata and authenticated polling leases.
- Bot `cloud.env.example`, `src/cloud-profile.ts`, `src/cloud-main.ts`, `src/polling-lease.ts`, `src/worker.ts`, `test/cloud.test.ts` and package command.
- Bot `src/main.ts`, `src/config.ts`, `src/api.ts`: preserve existing entry points while separating public links from the service API URL.
- API Phase 6A HTTPS regression fixture now tests a real API route, because liveness/readiness GETs deliberately support Render's plaintext health probes.

No package dependencies or lockfile dependency graphs changed. Existing Phase 6A changes remain uncommitted; they are prerequisites, not discarded or replaced. Generated check logs and isolated build snapshots are ignored. The earlier `docs/GIT-CHECKPOINT.md` remains an excluded review artifact.

## Hosting architecture and cost

Use one **paid API web service** serving the existing static `/wallet/` bundle and one **paid singleton Telegram worker**, in the same Render region/workspace. Only the API owns a persistent disk. The worker communicates via authenticated HTTP(S) and never mounts/copies the live database. The browser continues to use same-origin API requests; service tokens are not inserted into browser assets.

The prepared Blueprint uses `starter` (legacy small-compute alias), one instance each, Frankfurt, and a **1 GB disk at `/var/data`**. Region is a proposal: benchmark RPC latency and revise both services together before approval. Approximate minimum cost is **$7 + $7 + $0.25 = $14.25/month**; a $25 API tier plus a $7 worker and disk is about **$32.25/month**. These exclude tax, bandwidth/build overages, domain, off-host encrypted backups and RPC provider usage. Confirm the dashboard quote before purchasing. [Render's published small-compute and disk pricing](https://render.com/hosting/ghost).

Persistent disks require paid compute, are service-local/single-instance, are unavailable during build/pre-deploy jobs, and prevent zero-downtime disk-backed deployments. Plan an explicit maintenance window; do not scale API replicas over independent SQLite copies. [Render disk requirements](https://render.com/docs/disks). Same-region private service communication is supported; private hostname/port details must come from the actual service, not a guessed hostname. [Render private networking](https://render.com/docs/private-network).

Free web services sleep after inactivity and cannot attach a persistent disk. Background workers require paid compute. A sleeping/ephemeral service is unsuitable for durable invoice metadata and continuous Telegram monitoring; free Postgres is also not a durable substitute for this implementation. [Render free-tier limitations](https://render.com/docs/free).

**Do not apply `render.yaml` yet.** Creating a Blueprint can create paid resources and initiate the first deploy even with auto-deploy disabled. `autoDeployTrigger: off` prevents later automatic Git-triggered deployments; it is not a dry-run setting. Secrets are prompted on the API/worker service entries or referenced from the API; no `sync:false` environment-group shortcut is used. Existing Render services can retain older environment keys, so manually remove any accidentally inherited deployment credentials before future startup. [Render Blueprint reference](https://render.com/docs/blueprint-spec).

## Environment configuration

Cloud templates are documentation only: `apps/api/cloud.env.example` and `apps/bot/cloud.env.example`. Set actual values in Render's secret/environment settings after deployment approval. Do not populate/commit templates or upload local environment files.

### API

| Variable | Requirement/default |
|---|---|
| PORT | Required positive Render-assigned port; do not hardcode a different port in the start command |
| NODE_ENV | Cloud profile requires/sets `production` |
| HOST | Cloud profile sets `0.0.0.0`; conflicting supplied host is rejected |
| PUBLIC_WEB_ORIGIN | Required public HTTPS DNS origin only; no credentials/path/query/fragment, IP literal, local or internal hostname |
| WEB_ORIGIN | Derived from PUBLIC_WEB_ORIGIN; conflicting supplied values are rejected |
| BOT_API_TOKEN | Required shared service secret, at least 32 characters; preserve the existing dedicated value through a secure channel |
| TRUST_PROXY_CIDRS | Required explicit verified proxy IPs/nonzero CIDRs; never `true`, a hop count or `/0` |
| INTERNAL_API_CIDRS | Empty by default; optional **actual peer** allowlist for authenticated Render private HTTP traffic |
| PERSISTENT_DATA_DIR | Required absolute Linux mount, prepared as `/var/data` |
| INVOICE_DB_PATH | Required absolute `.sqlite` file beneath that real mount, prepared as `/var/data/invoices-testnet.sqlite` |
| CLOUD_MAINTENANCE | `true` by default; serves health/readiness only, without opening SQLite or exposing payment operations |
| CLOUD_ALLOW_EMPTY_DATABASE | `false` by default; only an explicitly approved brand-new empty demo may set `true` |
| QIE_RPC_URL | Official RPC 4 by default; only the existing RPC 4/5 allowlist is accepted |
| RPC_TIMEOUT_MS | Cloud default 3000; cloud limit at most 5000 ms per transport request |
| INVOICE_CONFIRMATIONS | Defaults to 2; values below 2 rejected |
| OPERATION_TIMEOUT_MS | Phase 6A default 20000; bounded validation retained |
| MAX_ACTIVE_OPERATIONS / MAX_RPC_CONCURRENCY | Defaults 16 / 8; same shared limiter across API RPC transports |
| MAX_RPC_CALLS_PER_OPERATION | Default 120; bounded historical/diagnostic work |
| PREPARATION_* | Phase 6A defaults: global quota 10000, merchant quota 100, retention 7 days |

The real mount is checked against Linux `/proc/self/mountinfo`, real paths and read/write access. Symlinked mount/parent/database paths are refused. Merely making an ephemeral `/var/data` directory is insufficient. Missing data fails closed outside maintenance or an explicit empty-database bootstrap. Normal startup checks existing DB integrity/schema read-only before the additive application initialization. New cloud files use a restrictive umask.

Normal cloud startup also rejects a database containing invoices for Hardhat or another deployed contract. Generic backup tooling supports both local and Testnet databases, but a local backup must never be activated as cloud Testnet data.

### Worker

| Variable | Requirement/default |
|---|---|
| API_BASE_URL | Required service API origin. Prefer HTTPS initially; it is **not** used in Telegram signing links in cloud mode |
| PUBLIC_WEB_ORIGIN | Required public HTTPS signing origin, identical to the API's advertised public origin |
| BOT_API_TOKEN | Same dedicated service credential as the API; Blueprint references the API's secret |
| TELEGRAM_BOT_TOKEN | Existing bot secret, worker only; never API/browser/build asset content |
| EXPECTED_CHAIN_ID | Fixed to 1983; conflicting supplied value rejected |
| API_TIMEOUT_MS | Default 25000; keep API operation deadline lower with headroom |
| CLOUD_POLLING_ENABLED | Default prepared value `false`; must be explicitly set `true` only after an approved singleton handover |
| CLOUD_PRIVATE_API_HTTP | `false` by default; explicit opt-in for a verified Render private hostname if needed |

If private HTTP is selected, use the actual Render internal hostname, enable CLOUD_PRIVATE_API_HTTP, and configure the API's INTERNAL_API_CIDRS to verified worker peer ranges. The API requires **both** that real socket peer allowlist and the service bearer token before allowing private plaintext service requests. It does not synthesize/trust a worker-supplied X-Forwarded-Proto or X-Forwarded-For. If trustworthy ranges are unavailable, use the public HTTPS API URL rather than broadening trust.

The public origin is separate even when both URLs happen to point to the same service. Telegram links are always `https://<approved-public-host>/wallet/#<invoiceId>`. No API hostname, token or chat identifier is appended. Bot startup verifies chain/deployment/config/readiness and exact public-origin agreement before any polling launch.

## Liveness, readiness and maintenance

- `GET /health`: process liveness, no SQLite opening/writing and no RPC call. This is the Blueprint's Render health path.
- `GET /ready`: returns 200 `{status:"ready"}` only after DB connection availability plus fresh chain/runtime-code verification; otherwise sanitized 503 `NOT_READY`.
- Readiness has a **4-second absolute budget**, at most one in-flight check, an eight-read budget and a five-second success/failure cache. Hung work retains its slot until it settles; callers do not create an unbounded queue.
- Exact liveness/readiness GET paths accept plaintext platform probes and reveal no infrastructure details. Public application routes still require trusted HTTPS; HSTS is emitted only for genuine/trusted HTTPS context. Phase 6A rate/origin/CSP/authentication controls remain active.
- Maintenance is a **startup setting**, not an unauthenticated toggle. It leaves the disk accessible to an operator while the process does not open the invoice DB. `/health` returns 200, `/ready` returns 503, and application routes return sanitized 503 `MAINTENANCE`.

Render health checks can restart unhealthy instances. Liveness is used for platform recovery so a short RPC outage does not itself trigger a restart loop; monitor `/ready` separately for application readiness. Normal cloud startup already requires deployment verification before exposing invoice functionality. [Render health-check behavior](https://render.com/docs/health-checks).

## Polling singleton and handover safety

The worker acquires an authenticated API lease before constructing an active polling flow. Ownership is an unlogged random UUID; SQLite atomically fences competing owners. The lease survives API restart, expires after 120 seconds and renews on a ten-second heartbeat and before/after `getUpdates`. Lost/expired ownership stops the worker; it cannot silently acquire a new owner's lease. Owner-matched release is idempotent. The Blueprint sets one worker instance and disables automatic deploys.

Cloud polling preserves pending updates (`dropPendingUpdates:false`); legacy local behavior is retained. Lease renewal and startup HTTP calls are bounded. Shutdown stops new notification ticks and polling; cloud shutdown has a 25-second process deadline. API-backed leases coordinate only workers sharing the **same API/database**. They cannot fence arbitrary third-party clients or the old local MVP bot, which does not participate in this protocol. Telegram conflicts, delayed network calls and process suspension are additional reasons to retain an explicit maintenance handover; no claim of impossible-to-duplicate external side effects is made.

For later worker updates, drain/stop the old worker before starting its replacement under approval. An overlapping replacement fails closed while the old owner keeps renewing; do not use a rolling deployment that waits for the replacement to poll before stopping the old owner. After a crash or restored lease, allow the old lease to expire rather than deleting a possibly active owner's row.

**Before enabling cloud polling:** obtain approval to stop/drain the local poller, verify that it is stopped, verify no webhook/other poller is active, finish the final database migration, and only then enable one cloud worker. Never start cloud and local pollers in parallel against separate database copies. No local bot was stopped and no Telegram settings/API operations were performed in this implementation.

## Backup, verification and safe restore tooling

After building the API, the following commands are available:

```text
npm --prefix apps/api run db:inspect -- --source <database.sqlite>
npm --prefix apps/api run db:backup -- --source <database.sqlite> --destination <new-backup.sqlite>
npm --prefix apps/api run db:verify -- --source <new-backup.sqlite>
npm --prefix apps/api run db:restore -- --source <verified-backup.sqlite> --destination <new-restored.sqlite>
```

These are **future operator commands, not actions performed against current data**. Source databases are opened read-only. The online SQLite backup API includes committed WAL records and avoids the unsafe practice of copying only the main file while a writer is active. The private temporary destination is checkpointed into a standalone database, checked and then atomically published without replacing any path. [Node 24 SQLite backup API](https://nodejs.org/docs/latest-v24.x/api/sqlite.html).

The tools check SQLite integrity, known schema version/tables/columns, primary-key deduplication constraints, basic invoice record consistency and orphaned invoice references. A companion `.sqlite.manifest.json` holds a file checksum and logical record fingerprint. Verification compares both before restore. The manifest contains no row contents or source path. Neither CLI success nor failure logs record contents, secrets or raw database errors.

Restore accepts a valid backup/manifest pair and publishes to a **new `.sqlite` destination only**. Existing files, symlinks, WAL/SHM/journal sidecars or manifests cause refusal. It never removes/replaces an old database or its sidecars. Temporary files use exclusive creation/owner permissions; crash-incomplete publications are refused by verification rather than silently activated. Restored logical content is compared against the verified backup, including authorization grants, submitted hashes, notification states, preservation markers and leases.

Checksums detect corruption but are not an authenticity signature if an attacker can replace both files. Protect the pair, record a trusted checksum separately, encrypt off-host copies and restrict access. A backup is a sensitive invoice/Telegram-data export even without wallet keys. The utility does not upload/encrypt/schedule backups or provision object storage; those operator policies remain required. A disk-only copy is not a disaster-recovery backup. Decide backup frequency/RPO/retention and test restores regularly.

Keep backup pairs immutable. A restored target's manifest describes its **pre-activation** state: opening it with the application can add schema objects/change WAL mode, and later writes legitimately change it. Inspect an active database or make a fresh backup; do not compare active data to an old backup checksum and assume corruption.

### Proposed migration procedure — separate approval required

1. Review cloud configuration, budget, proxy trust and a consistent offline rollback plan. Validate the Blueprint with Render's tooling before provisioning. No production deployment key is needed.
2. After explicit resource/deployment approval, create the API/disk in **maintenance mode**. Keep cloud polling disabled. Do not enable public preparations before migration.
3. During a separately approved cutover window, stop/drain the old local bot and freeze local API writes. **This phase did not stop them.** Preserve the existing DB and environment files in place.
4. Run a read-only integrity inspection and final online backup of the source. With writers frozen, compare source and backup logical fingerprints for an exact cutover snapshot. Securely copy the backup and its manifest to the approved destination; do not copy just a live SQLite main file.
5. From the future Render runtime shell, verify the received pair. Restore it to a new name under `/var/data`, for example `/var/data/invoices-testnet-cutover.sqlite`. Never overwrite `/var/data/invoices-testnet.sqlite` or reuse stale sidecars.
6. Set INVOICE_DB_PATH to the restored filename. Retain the original source and protected off-host backup. Verify grants, notification states and transaction references through the tooling without publishing row data.
7. With separate restart approval, set CLOUD_MAINTENANCE=false and restart the cloud API. Normal startup validates mount, database and deployment; schema additions are idempotent. Check `/health`, `/ready`, public `/wallet/` and the exact public link origin.
8. Once old pollers are confirmed stopped and the new API/DB is authoritative, set CLOUD_POLLING_ENABLED=true and start exactly one cloud worker. Confirm lease ownership through service behavior/logs without printing token/owner values. Do not clear notification claims to force a test alert.
9. Run read-only browser/wallet checks first. A new real invoice/payment demonstration requires separate transaction approval.

### Rollback

Keep the old deployment and source DB frozen while validating the new one. Before any rollback, disable/drain the new bot and freeze new writes under approval, then take and verify a new backup of the **current authoritative cloud DB**. Roll back application code while preserving that current state if schema compatibility is confirmed by tests/inspection. This phase uses additive tables, and the backup tool accepts the known legacy invoice schema and the new optional tables.

If code/data compatibility fails, restore a verified backup to another **new** filename and validate before switching. A pre-cutover backup must not replace a DB that has accepted newer preparations/grants/notification outcomes: doing so loses data and can repeat alerts. Reconcile newer writes/notification outcomes or remain in maintenance; do not silently reactivate a stale local copy. On-chain payment truth persists, but private descriptions, routing, grants and outbox outcomes cannot all be reconstructed from chain events. Do not run old and new bots together during rollback.

Do not publicly roll back to an older artifact that removes Phase 6A abuse/security controls. Keep maintenance enabled or choose a compatible hardened release instead.

## Build reproducibility and Linux status

The cloud build runs at repository root, preserving API/web sibling paths. It installs from the API/web/bot lockfiles with development build tools explicitly included, then typechecks and builds. It does not install Hardhat, compile/deploy contracts or use a deployment key. The reviewed ABI/runtime hash source is part of the candidate release. Build child processes strip credential-like environment variables; the web bundle is also checked against any supplied service-secret values.

The candidate source was exported to an ignored isolated directory without `.git`, dependencies, generated builds, populated environments, databases or review scratch files. A fresh locked-install/build exercise succeeded on Windows Node **24.16.0**. This demonstrates the candidate can build without the working machine's per-app dependency trees or local data. Because Phase 6A/6B are deliberately uncommitted, this is a **clean-source candidate build**, not a claim that the currently published MVP commit contains the new cloud files. A future approved release must repeat a true clean-checkout build after including all candidate source/lockfiles.

The prepared Render runtime is pinned to Node **24.22.1**, currently documented for new services; project engines remain Node 24. Actual execution on that Linux version, a real Render disk mount and actual proxy ranges is **not yet verified**. No usable Linux environment was available through the installed WSL command, and Docker was unavailable; no OS/runtime was installed to bypass this. Portable Node APIs, shell-free build commands and simulated mount checks were reviewed/tested, but this is not equivalent to a Linux smoke test. [Render Node version configuration](https://render.com/docs/node-version).

## Automated validation

| Component | Typecheck | Build | Tests |
|---|---|---|---|
| API | PASS | PASS | **117 passed, 0 failed** |
| Bot | PASS | PASS | **33 passed, 0 failed** |
| Web signing interface | PASS | PASS | **196 passed, 0 failed** |
| Contracts | PASS | PASS | **77 passed, 0 failed** |

Total: **423 tests passed**. Contract checks include the full Phase 5 invoice-to-payment/receipt/notification-deduplication integration on isolated in-memory chain 31337. No external node, real Telegram transport or public broadcast is used.

New coverage includes cloud identity/settings rejection, secret/compatibility refusal, persistent-mount/empty-data guards, committed WAL backup, exact logical restore, grant/deduplication preservation, existing-target/sidecar refusal, corruption/version/schema handling, legacy additive initialization, readiness single-flight/cache/deadline behavior, safe health/maintenance responses, private peer+token authentication, lease authentication/fencing/restart behavior, public link separation and Blueprint safety defaults. Existing Phase 6A abuse/timeout and merchant/customer-flow tests still pass.

Commands executed:

```powershell
npm.cmd --prefix apps/api run check
npm.cmd --prefix apps/bot run check
npm.cmd --prefix apps/web run check
npm.cmd --prefix apps/contracts run build
npm.cmd --prefix apps/contracts run typecheck
Push-Location apps/contracts
node node_modules/hardhat/dist/src/cli.js --network hardhatMainnet test nodejs
Pop-Location
# Executed only inside the isolated clean-source snapshot:
node scripts/cloud-build.mjs all
```

The configured name `hardhatMainnet` refers to EDR-simulated chain 31337, not QIE Mainnet. A pre-existing non-failing Hardhat `network.connect()` warning remains. A Windows manifest-fsync access issue found in disposable backup tests was corrected without weakening verification. Final checks above pass. Blueprint structure/security defaults are locally tested; no Render API validation/provisioning was performed.

## Remaining blockers before Phase 6C/deployment

- Explicit approval for deployment/resource spending, migration maintenance, service restarts and poller handover is still required.
- Supply and verify the actual public domain, ingress/private peer ranges, internal API hostname and runtime secrets. Do not guess proxy trust to make HTTPS checks pass.
- Validate the Blueprint against Render and run the candidate on Linux Node 24.22.1 before public cutover. Measure RPC latency from the selected region and tune bounded timeouts if needed.
- Perform a real protected backup/restore drill and migration comparison only after approval; existing real data was deliberately untouched here.
- Put encrypted off-host backups, retention, disk/RPC/readiness alerts and recovery ownership in place. Single-disk SQLite means one API and deployment downtime; replicas require a future database architecture change.
- API rate limits and RPC budgets remain process-local. RPC failover is startup-only. Durable indexing and notification outbox/reconciliation improvements remain outstanding.
- The existing at-most-once notification trade-off remains: a crash after claiming can lose an alert. Leases reduce concurrent workers but do not turn Telegram delivery into exactly-once messaging.
- Native QIE Wallet public E2E acceptance, AI functionality and Mainnet readiness remain separate from this cloud configuration work.
- No Phase 6A/6B commit or push has been made; the stable MVP branch/tag remain unchanged.

**Phase 6B stops here. Wait for explicit approval before Phase 6C or any deployment/cutover action.**
