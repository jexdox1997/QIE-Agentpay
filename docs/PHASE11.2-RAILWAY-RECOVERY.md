# Phase 11.2 — Railway process recovery corrections

November 28, 2026, Africa/Lagos. Targeted corrections only. No deployment, software installation, live service restart, live database migration, model generation, transaction, commit or push is part of this work.

## Corrected shutdown behavior

`deploy/railway/shutdown.mjs` now owns a single idempotent shutdown promise. The supervisor marks itself stopping immediately and closes public ingress. The controller checks both exit code and signal state before signalling or waiting for a child. An already exited worker no longer prevents the API from receiving SIGTERM. A failed spawn without a PID is not treated as a live process.

Normal shutdown drains the worker before the API and exits as soon as both children are reaped. Repeated signals share the same shutdown operation. If graceful draining exceeds 35 seconds, all remaining direct children receive SIGKILL; reaping gets a further bounded 2 seconds and the supervisor exits with a failure status rather than claiming a clean drain. Railway's existing 60-second drain allowance covers that 37-second bound. There are no detached children or shell wrappers in the production launch path.

Tests cover a previously exited worker, API-first failure, repeated shutdown, bot-before-API ordering, failed spawn/API-only startup, a stuck worker requiring forced termination, exit racing signal delivery, and actual termination of two disposable Node child processes. No production process is signalled by these tests.

## Corrected polling lease recovery

The API client recognizes a retryable busy result only for the authenticated acquire route with HTTP 409 and exact `POLLER_LEASE_BUSY` code. It preserves the existing sanitized `UserError` handling for other failures. Wrong status/code, malformed responses, authentication failures, RPC errors and ambiguous transport failures are not retried as lease contention.

The Railway worker opts into `PollingLease.acquireWhenAvailable`. Other entry points keep their existing single-attempt acquisition behavior. Recovery waits at most 130 seconds, with 5-second abortable delays and no more than 27 attempts. The same randomly generated owner is used throughout an attempt sequence; no active lease is deleted, stolen or reset. An active owner renewing its lease causes the contender to time out safely. A crashed owner can be replaced only after the API's existing 120-second lease expires.

SIGINT/SIGTERM during acquisition aborts the HTTP request or retry sleep, closes any opened AI ledger handle and returns before creating Telegram polling, notification or event timers. If cancellation races a known successful grant, the worker attempts an owner-checked release. A lost/ambiguous acquire response fails startup; the possibly granted lease is left to expire, not retried blindly. The client cancellation promise settles even if a transport ignores its abort signal; a late response cannot resume worker initialization. Release cleanup remains bounded by the existing API-client deadline.

No notifier or polling work begins until lease acquisition succeeds. Existing periodic renewals, ownership checks surrounding `getUpdates`, notification outbox fencing and ambiguous-delivery protections remain unchanged. A SQLite lease still cannot coordinate independent local/cloud database copies: the old local poller must be explicitly drained before migration activation.

## Lifecycle budgets

| Operation | Budget |
|---|---:|
| Existing API readiness startup | 90 seconds |
| Lease acquisition | 130 seconds; maximum 27 attempts |
| Busy retry interval | 5 seconds |
| Worker startup envelope | 240 seconds |
| Railway deployment health window | 360 seconds |
| Graceful combined shutdown | 35 seconds |
| Forced-child reap allowance | 2 seconds |
| Railway termination allowance | 60 seconds, unchanged |

The worker envelope covers up to 50 seconds of existing two-call identity preflight, the lease window and remaining Telegram initialization time. The deployment gate covers the 90-second API budget plus the worker envelope with margin. These are aligned process-lifecycle bounds, not blanket increases to blockchain or AI timeouts. Gemini model, timeout, output budget, usage limits and retries are unchanged.

## Security and compatibility review

- No changes to contracts, deployment records, chain identity, fee selection, wallet approval or merchant signing.
- No API security limit, receipt check, canonical RPC proof or outbox ownership rule is weakened.
- Busy recognition is tied to one exact route/status/code; generic 409s are not retried.
- No secret, private key, message content, chat ID or provider error body is added to logs.
- Graceful shutdown, forced deadlines and startup cancellation operate only on supervisor-owned children.
- Cancellation can leave a server-side lease until expiry after an uncertain response. This is conservative downtime, not permission for a second poller.
- Exactly-once Telegram delivery remains impossible; existing uncertain-delivery reconciliation remains required.

## Free Linux container testing option

Read-only hardware inspection found Windows 11 Home, build 22631, x64, about 11.9 GiB RAM, SLAT and VM-monitor extensions present. **Firmware virtualization is disabled** and no hypervisor is active. No Docker/Podman engine or usable WSL distribution has been verified. Nothing was installed, enabled or rebooted.

The simplest GUI-managed free personal-development option is Docker Desktop with its WSL 2 backend. It requires virtualization, a supported Windows servicing version and at least 8 GB RAM. Home supports Linux containers; no paid Windows Pro upgrade is required merely for Linux containers. Check the installed Windows release against current supported versions before installation. [Official Docker installation and eligibility](https://docs.docker.com/desktop/setup/install/windows-install/).

**Future installation procedure, requiring separate approval and a protected maintenance window:**

1. Preserve verified database/ledger backups and plan the live application shutdown/recovery before any reboot. Firmware changes and OS upgrades must not be done during this preparation task.
2. Enable Intel VT-x/AMD-V in firmware using the computer manufacturer's instructions. Confirm virtualization is enabled afterward. Review/update Windows servicing compatibility if needed.
3. In an approved elevated PowerShell session, install/update WSL using Microsoft's documented procedure. For example:

```powershell
# DO NOT RUN until installation and any required reboot are approved.
wsl --install -d Ubuntu-24.04
# If a reboot is required, stop here and use the approved maintenance procedure.
wsl --update
wsl --version
wsl --list --verbose
```

4. Download Docker Desktop only from the official page, verify its signed publisher, install with the WSL 2 backend and Linux containers selected, and use the free personal-development entitlement. Do not enable Kubernetes or a paid subscription. [Microsoft WSL instructions](https://learn.microsoft.com/en-us/windows/wsl/install).
5. After approval, verify `docker version` and `docker info`, then build the exact image. Test with a disposable named `/data` volume, container limits `--memory=512m --memory-swap=512m --cpus=1`, a loopback-only host mapping such as `127.0.0.1:18080:8080`, and maintenance enabled first. Do not mount authoritative databases. Test active behavior only with isolated validated copies and a mocked Telegram transport; never start a second real bot or call Gemini generation. Measure cgroup peak/RSS and OOM state, not just V8 heap limits.

A lighter command-line alternative is Docker Engine inside WSL Ubuntu, using Docker's official signed apt repository. It shares the firmware/reboot prerequisites and requires more manual setup; do not install it alongside Desktop accidentally. [Official Ubuntu Engine installation](https://docs.docker.com/engine/install/ubuntu/). An already available Linux computer would avoid rebooting the live Windows host, but none has been identified.

## Revised Monday checklist

1. Complete Linux image, memory, signal and mount tests before approving active deployment; current Windows tests do not satisfy this gate.
2. Keep maintenance on and polling off during volume creation/import. Confirm the existing Railway project, one replica, available credit, exact HTTPS origin and no automatic deployment trigger.
3. Separately approve and verify the final local bot/API drain; take the coordinated invoice/AI-ledger snapshots only after writers stop.
4. Import to new persistent destinations; verify checksums, integrity and logical records including grants, outbox attempts/cursors and AI salt/reservations. Preserve all backups and original databases.
5. Do not clear imported leases. A stale lease should recover within the bounded acquisition window. An actively renewing lease should prevent startup, not be overridden.
6. Activate with explicit handover flags only after the old poller is proven stopped. Verify readiness, unique lease ownership, historical paid receipt, deterministic commands and correct public signing origin without an AI prompt or transaction.
7. Rehearse rollback: stop cloud writers first, snapshot the latest cloud pair, restore to new local paths when cloud activity exists, then restore one local poller and signing origin. Never overwrite or restore stale counters/notifications over newer data.

## Updated proposed checkpoint manifest

Keep all 16 files listed in `PHASE11.1-RAILWAY-REVIEW.md` and add:

1. `apps/bot/src/api.ts`
2. `apps/bot/src/polling-lease.ts`
3. `apps/bot/test/lease-recovery.test.ts`
4. `deploy/railway/shutdown.mjs`
5. `deploy/railway/shutdown.test.mjs`
6. `docs/PHASE11.2-RAILWAY-RECOVERY.md`

Total proposal: **22 files**, including Phase 11/11.1 documentation updated to reference the corrections. Exclude stale `docs/GIT-CHECKPOINT.md`, populated environments, credentials, every database/ledger/sidecar, logs, backups, generated outputs and `.checkpoint` recovery artifacts. Proposed commit remains `feat: prepare single-service Railway Mainnet deployment`. No staging, commit or push is performed.

## Validation and readiness

Final results:

| Check | Result |
|---|---:|
| Contracts, isolated Hardhat tests | 87 passed |
| API | 165 passed |
| Bot, including recovery/cancellation regressions | 121 passed |
| Wallet interface | 199 passed |
| Railway helpers and shutdown regressions | 19 passed |
| **Total** | **591 passed, zero final failures** |
| Application typechecks | All four passed |
| Application builds | All four passed |

API/bot/web outputs were isolated under `.checkpoint/railway-recovery-build`, not the live release. Contract compilation/interface export did not introduce tracked contract or deployment changes. Existing Hardhat `network.connect()` deprecation warnings remain. The final complete bot suite ran with `node --import tsx --test --test-concurrency=1 test/*.test.ts`: an intermediate parallel run encountered the existing short-timeout `ai-diagnostics` fixture assertion (118/119), which passed in the final serial suite including the subsequent new tests. No live AI request was used and that unrelated test was not changed.

New tests include successful recovery after contention, exact busy error classification, nonretryable failure behavior, maximum attempt count, HTTP deadline/abort enforcement including a transport ignoring abort, simultaneous HTTP-client election of one owner, safe restart after expiry, retry-sleep cancellation, release after known grant/cancellation race, and an actual isolated worker shutdown before any Telegram/network work. The seven shutdown regressions include disposable real subprocess reaping as well as deterministic deadline/order tests.

Preservation checks passed: all **53** active release fingerprints unchanged; Mainnet/Testnet critical invoice/payment/authorization/notification records unchanged; entire AI ledger unchanged; SQLite integrity `ok` for all three databases; existing live processes remain present. Authorized AI testing allowance remains **four**, with no generation or quota reset. Backups and recovery files were preserved.

Final credential scan reports zero findings across **213** eligible files and the local history, zero sensitive-file/ignore-rule failures, and an empty index. An independent comparison against the ACL-protected Mainnet signer reports zero matches without printing values. The eligible scan is broader than the 22-file proposal and includes the excluded stale checkpoint document. HEAD and `v1.0.0-mainnet` remain `225e7e3d3b033b2d6cd554af2598bded0ca84421`. No commit, tag or push was created.

**Revised assessment:** R01/R02 are corrected and regression-tested. **GO for review of the preparation checkpoint; NO-GO for active Railway deployment until Linux container/memory validation, account-credit and migration gates pass.** The public Quick Tunnel remains a known separate availability blocker and was not restarted. Windows memory figures remain estimates for Linux, not proof of a 512 MB cgroup result. A preparation checkpoint does not authorize automatic deployment.
