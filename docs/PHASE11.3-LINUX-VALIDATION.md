# Phase 11.3 — GitHub Actions Linux container validation

Prepared November 28, 2026, Africa/Lagos. **Workflow preparation only: no commit, push, dispatch, installation, reboot, Railway deployment, live restart, transaction or Gemini generation.** Preserve `v1.0.0-mainnet` and all authoritative databases and AI accounting.

## Design

`.github/workflows/railway-linux-validation.yml` builds the actual root `Dockerfile` as `qie-railway-ci:local` on a standard `ubuntu-24.04` GitHub-hosted runner. No registry push occurs. It is triggered only by `workflow_dispatch`, runs only for public repositories on `main`, has `contents: read`, disables persisted checkout credentials, pins third-party actions to verified commit SHAs and permits one validation run at a time. Timeout is 25 minutes. There is no deployment token, environment approval bypass or secret input.

Standard hosted runners for public repositories are free; the private-repository guard avoids assuming an available paid/private minute allowance. Results artifacts are small aggregate JSON files retained for three days. Do not select larger runners, add billing or remove the public-repository gate without a separate decision. [GitHub billing documentation](https://docs.github.com/en/actions/concepts/billing-and-usage), [workflow permissions and manual triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax).

The orchestrator uses UUID-owned container/volume names and removes only its own disposable resources. Every runtime, helper and negative-test container uses `--network none`. Application instances have `--memory 512m --memory-swap 512m --cpus 1`; no host ports, Docker socket, host networking or real database paths are mounted. The image build necessarily downloads its base image and locked npm dependencies; it has no application credentials and does not start the application. The offline guarantee applies to runtime acceptance containers, not package-registry downloads during image construction.

## Test-only mock boundary

`deploy/railway/ci/` is excluded by `.dockerignore`; it is mounted read-only at `/ci` for acceptance tests. The image entrypoint and compiled API/bot code are unchanged. The harness supplies `NODE_OPTIONS=--import=/ci/preload.mjs` only to those isolated test instances. No production CI-mode flag or bytecode-check bypass was added.

- The ethers transport returns synthetic JSON-RPC data matching the pinned genesis/deployment anchors and public runtime bytecode. Actual ethers formatting and application receipt/event validation still run.
- The public bytecode fixture `runtime.json` is generated from the compiled contract and locally checked against the deployment runtime hash. It contains no private key or signed transaction.
- The Telegraf transport returns a synthetic bot identity, bounded mock polling and deterministic `/help`, `/network`, `/ai_usage` and balance messages. It never contacts Telegram. Mock polling waits two seconds to avoid a tight loop amplifying internal API requests.
- Gemini's adapter loads using a clearly synthetic key and the existing free-tier settings. No model classification/generation is initiated; unexpected external fetches fail immediately. No live API key is required or passed.
- Unknown or mutating JSON-RPC methods, including transaction submission and personal signing, are rejected by the fixture. Kernel network isolation blocks any missed interception as well.
- A negative connectivity probe runs without the preload and verifies all four configured external hostnames cannot be reached. It sends no credentials and cannot generate AI content or submit a transaction.

These are **synthetic network claims**, not a live Mainnet connectivity or financial acceptance test. Mainnet contract/address configuration and runtime hash remain unchanged.

## Disposable persistence

`seed.mjs` imports the image's real storage classes to create fresh, clearly synthetic SQLite files in the UUID-named volume:

- `/data/invoices-mainnet.sqlite`: prepared invoice plus a paid invoice with matching synthetic creation/payment receipts and events; a merchant alert authorization marker, already-sent notification/outbox record and delivery attempt.
- `/data/ai-usage.sqlite`: a synthetic identity salt and one durable synthetic reservation/outcome.

The production entrypoint must set volume directory ownership to UID/GID 1000, directory mode 0700 and SQLite mode 0600. Active API and worker processes must run after the privilege drop. Snapshots compare invoice/security/outbox/delivery and complete AI table digests across shutdown, crashes, restart and container recreation. Operational cursors may advance normally and are excluded from immutable fixture digests. No fixture or production database is uploaded as an artifact.

The CI Docker volume is not a simulation of Railway's 0.5 GB disk quota or its exact filesystem performance. Real Railway storage import and capacity checks remain migration gates.

## Container acceptance scenarios

1. Confirm the production image contains no `/app/deploy/railway/ci` directory or populated root environment file.
2. Start without `/data`; require a fail-closed exit. Start with the real disposable mount and default maintenance; require Railway-host `/health` 200, `/ready` and wallet unavailable, private routes denied and no API/worker children.
3. Activate the actual gateway/API/bot entrypoints using synthetic configuration. Require readiness, wallet assets, chain information, bytecode proof, a verified synthetic paid invoice and a distinct prepared invoice.
4. Check fixed PORT/public host/HTTPS handling, rejected POST origin, private-path/credential/traversal denials, UID/modes and exactly one API/worker child.
5. Run four concurrent read clients (48 total reads), six unsigned fee previews and deterministic mocked Telegram interaction. Keep existing security rates/concurrency limits unchanged. Require no duplicate payment alert for the already-sent fixture.
6. Start a second isolated container against the same disposable volume. Its API may start, but its worker must remain lease-blocked and public readiness unavailable. Stop it while acquiring; the first worker must remain ready.
7. Stop the first container gracefully within 37 seconds; require clean exit, released polling lease and unchanged fixture/AI digests.
8. Insert a fresh synthetic 120-second stale lease while all writers are stopped. Recreate the container, require an initial non-ready/no-polling state, then successful readiness only after safe expiry. Do not shorten production lease TTL or delete a lease.
9. SIGKILL only the test worker. Require supervisor/API exit with failure status and no OOM flag. Start the same container again: require another safe lease wait and preserved records. This explicitly validates container restart without changing production restart policy.
10. Gracefully stop/remove the container and create another from the same image and volume. Require readiness, original paid/prepared states and unchanged durable fixture records. Cleanup only run-owned resources.

The orchestrator does not rely on an untested Docker daemon restart policy; it explicitly starts the failed container after verifying its exit. Railway's own restart/volume scheduling still requires platform verification later.

## Measurements and acceptance thresholds

Telemetry samples cgroup v2 every 250 ms from the supervisor test preload. It records phase sample counts, totals and peaks, kernel `memory.peak`, `memory.events`, `memory.max`, `memory.swap.max` and `cpu.max`. Docker HostConfig and OOM flags are checked independently.

| Gate | Required result |
|---|---|
| Hard memory limit | 536,870,912 bytes (512 MiB) |
| Swap allowance | Zero; memory-swap equals memory |
| CPU quota | 1 vCPU, quota equals period |
| Idle sampling | At least 20 samples during a 10-second idle interval |
| Idle mean | Below 320 MiB |
| Startup/workload/recovery kernel peak | Below 448 MiB, retaining at least 64 MiB headroom |
| OOM events / OOM kills | Zero; Docker OOMKilled false |
| Runtime external access | Blocked for Telegram, Gemini and both RPC hosts |
| Fixture preservation | Exact compared-table digests unchanged across lifecycle tests |
| Graceful shutdown | Under 37 seconds; exit 0 and lease released |
| Unexpected worker death | Entire container stops; exit 1 |
| Stale lease | Full 120-second expiry respected, no early polling |

Diagnostic Node processes, transport mocks and telemetry count toward memory; no overhead is subtracted to manufacture a pass. This makes measurements conservative for the tested synthetic scenario, but cannot substitute for real production load. The tiny fixture dataset and mocked latencies do not prove memory behavior for a large database or a slow external provider.

If a threshold fails, retain the failed aggregate report and investigate. Do not raise thresholds, remove isolation, reset a lease or relax receipt verification merely to obtain green CI. Missing cgroup v2 data fails acceptance. [Docker memory, swap and CPU controls](https://docs.docker.com/engine/containers/resource_constraints).

## Safe execution plan — separate publication/dispatch approval required

1. Review the exact 34-file proposal below and final credential scan. Confirm Railway auto-deploy is disabled before publishing the checkpoint; pushing a Dockerfile must not start a cloud service accidentally.
2. After explicit approval, commit/push the reviewed checkpoint to `main`, preserving `v1.0.0-mainnet`. This workflow has no push trigger and must not execute automatically.
3. Verify repository visibility is public and the workflow diff, action SHAs and commit SHA match the reviewed snapshot. No repository/environment secrets should be added for this workflow.
4. After dispatch approval, use GitHub Actions → **Railway Linux container validation** → Run workflow → `main`. Alternatively, the operator can use:

```powershell
# Future operator commands only; not executed during preparation.
gh workflow run railway-linux-validation.yml --ref main --repo jexdox1997/QIE-Agentpay
gh run list --workflow railway-linux-validation.yml --repo jexdox1997/QIE-Agentpay
gh run watch RUN_ID --exit-status --repo jexdox1997/QIE-Agentpay
```

5. Review the run summary and `railway-linux-results` artifact. Record the actual run URL, tested commit/image identity, scenario results and memory numbers before changing the deployment assessment. A skipped job, missing report, failed assertion or timed-out run is not validation.
6. Even a passing run authorizes no Railway deployment, live database transfer, polling handover or Mainnet transaction. Request those approvals separately.

Expected cold build plus lifecycle validation is roughly 8–15 minutes, depending on dependency downloads and hosted-runner load. Two real stale-lease waits account for approximately four minutes. The 25-minute job cap bounds the run; no automatic workflow retry or paid fallback exists.

## Revised checkpoint manifest

Retain the 22-file Phase 11.2 proposal and include these 12 additional files:

1. `.gitignore` — ignore aggregate CI output.
2. `.github/workflows/railway-linux-validation.yml`
3. `deploy/railway/container-ci.test.mjs`
4. `deploy/railway/ci/README.md`
5. `deploy/railway/ci/model.mjs`
6. `deploy/railway/ci/paths.mjs`
7. `deploy/railway/ci/preload.mjs`
8. `deploy/railway/ci/probe.mjs`
9. `deploy/railway/ci/run.mjs`
10. `deploy/railway/ci/runtime.json` — required public fixture, not deployment output or a secret.
11. `deploy/railway/ci/seed.mjs`
12. `docs/PHASE11.3-LINUX-VALIDATION.md`

Total: **34 files**. Existing `.dockerignore` now also excludes the entire CI fixture directory from production images. Existing Phase 11 preparation documentation links to this workflow route. No production application source changed in Phase 11.3. Continue excluding stale `docs/GIT-CHECKPOINT.md`, all populated environments, credentials, databases/sidecars, ledgers, backups, raw logs, generated results and `.checkpoint` recovery files. Do not use blanket staging.

## Actual results and remaining blockers

Locally verified: **25/25 deployment-helper tests passed**, including six new fixture/workflow tests. The runtime fixture hash, forbidden RPC operations, pinned anchor model, actual ethers/InvoiceChain receipt verification and actual unsigned fee estimator passed with mocked transport. CI JavaScript syntax checks pass. Workflow structure was statically reviewed; Python/YAML tooling was unavailable, and no GitHub workflow validation or Actions execution has occurred. These are Windows-host checks; no Docker image was built or run here.

The previous complete Phase 11.2 baseline remains **591 passing tests**, with all four application builds/typechecks passing. It was not rerun in full for CI-only changes. No hosted-runner result or Linux memory measurement exists yet. Local isolated compiled API metadata was prepared under `.checkpoint/railway-recovery-build` for proof tests; the 53-file live release is not rebuilt or edited.

Final local security/preservation review: zero credential findings across 224 eligible files, zero sensitive-path/ignore-rule failures and no staged files. Independent protected Mainnet signer comparison also found zero matches. All 53 live runtime fingerprints, Mainnet/Testnet critical record digests and the entire AI ledger remain unchanged; SQLite integrity is `ok` for all three databases and the authorized four-request AI budget is untouched. Existing services, backups and recovery files were not restarted, migrated or removed. HEAD and `v1.0.0-mainnet` remain unchanged.

**Assessment: GO for review of the workflow/checkpoint; NO-GO for active Railway deployment pending successful approved GitHub Actions execution and the existing credit, migration, persistent-storage and singleton handover gates.** The existing public tunnel failure is separate and no tunnel recovery is authorized by this workflow.

## Phase 11.4 pre-publication verification

The approved 34-file snapshot was revalidated on November 28: **597 tests passed** (contracts 87, API 165, bot 121, wallet 199, deployment helpers 25), with all four application typechecks and builds passing. Application outputs were isolated under `.checkpoint/railway-publication-build`; the helper proof modules match that fresh API compilation. No hosted-runner workflow was dispatched and no Linux container results are claimed.

Working-content and protected signer scans found no credentials or sensitive-file inclusions. The 53-file live runtime, Mainnet/Testnet record digests and complete AI ledger passed preservation checks; all database integrity checks returned `ok`. The four-request AI budget was untouched. The operator confirmed Railway automatic deployments are disabled before publication. The existing `v1.0.0-mainnet` annotated tag remains unchanged locally and remotely. Publication does not authorize workflow dispatch or deployment.
