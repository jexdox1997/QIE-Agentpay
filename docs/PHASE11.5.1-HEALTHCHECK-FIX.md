# Phase 11.5.1 — CI maintenance health probe correction

Prepared November 28, 2026 (Africa/Lagos). Targeted proposal only: no commit, push, dispatch, deployment, live restart, database migration, transaction or AI generation.

## Evidence and root cause

Inspected GitHub Actions run [46194635682](https://github.com/jexdox1997/QIE-Agentpay/actions/runs/46194635682), attempts 1 and 2, at commit `599781ec52bf3fd81c776104f251c4f803f293e6`. Job IDs: 141132969666 and 141135839775. Both decoded job logs show `400 !== 200` at `/ci/probe.mjs:11:104`; the test container uses Node v24.22.3. Image build succeeded; failure occurs before active startup, workload or memory acceptance. No new run was dispatched to investigate.

The failed request is `GET http://127.0.0.1:8080/health`, intended to carry `Host: healthcheck.railway.app`, without `X-Forwarded-Proto`. The gateway permits exactly that GET/path/Host health check before applying the normal public Host/HTTPS guard.

The CI fixture used Node `fetch()` with a Host override. A local Node v24.16.0 wire-capture reproduction showed fetch sending the URL authority (`127.0.0.1:<ephemeral-port>`) instead of the supplied Railway Host. The same request through `http.request()` preserved `healthcheck.railway.app`. Without the intended Host and without forwarded HTTPS, the gateway correctly returns HTTP 400 `invalid_origin`.

Historical CI logs did not capture the received Host or response body. The mechanism is directly reproduced locally and matches the failing request and exact gateway branch; it is not a claim that the old CI logs contained packet/header capture. There is no evidence here that Railway itself sends the wrong Host.

**Diagnosis: synthetic HTTP fixture defect, not a demonstrated Railway gateway compatibility defect.** Other probe requests also relied on Host overrides and needed the same transport correction to avoid the next false failure.

## Minimal correction

`deploy/railway/ci/http.mjs` uses Node core HTTP, constrained to loopback, preserving explicit Host/method/body and returning response metadata. It retains a bounded 26-second deadline and limits response bodies to 1 MiB. It does not follow redirects or add external destinations. All gateway probes, including maintenance, wallet, public-origin checks and private API readiness, use this helper. The native-fetch negative external-connectivity probe remains unchanged.

**The production gateway is unchanged.** The exception still applies only to exact `GET /health` with exact `healthcheck.railway.app`. Other requests still require the configured public Host and forwarded HTTPS; private/unknown routes and invalid origins remain denied. Memory limits, 448 MiB peak/320 MiB idle thresholds, no-swap/1-vCPU limits, network isolation and lease checks are unchanged.

## Failure reporting

`failure.mjs` converts status mismatches into a bounded `CI_FAILURE` marker, then sanitizes it again when the host reads Docker stderr. It retains only scenario, safe relative path, expected status, actual status and an allowlisted gateway/API reason. Arbitrary messages, response bodies, headers, credentials and raw Docker stderr are not included in aggregate artifacts.

For this failure the report will contain:

```json
{
  "scenario": "maintenance",
  "path": "/health",
  "expectedStatus": 200,
  "actualStatus": 400,
  "reason": "invalid_origin"
}
```

The orchestrator preserves this structured detail, retains the last readiness-probe failure when its deadline expires, and renders the failure in the Actions summary. Metrics show `not_reached` in the summary when startup failed, rather than displaying only `null`. Non-HTTP/transport failures use explicit `unavailable` fields and a sanitized fallback reason rather than inventing an HTTP response.

## Regression coverage

Six new local tests exercise the actual unchanged gateway callback extracted from `start.mjs`, served on a disposable loopback port; they do not execute its Linux mount checks or start any live application:

- Railway health Host without forwarded HTTPS returns maintenance 200.
- The exception does not apply to `/ready`, internal routes, query variants or POST.
- Wrong public Host and missing forwarded HTTPS still return 400; private paths remain denied.
- Host overrides and POST bodies arrive intact through the new helper.
- A mismatch survives Docker-stderr parsing with structured status/path/reason.
- Arbitrary upstream details and malformed diagnostic paths are redacted.

Local gateway tests are not a substitute for running the real Docker container on Linux. An approved corrective publication and Actions dispatch are still required to verify the complete workflow.

## Proposed corrective commit

Suggested message: `fix: preserve CI healthcheck Host and report probe failures`.

Exact intended files:

1. `deploy/railway/ci/http.mjs`
2. `deploy/railway/ci/failure.mjs`
3. `deploy/railway/ci/probe.mjs`
4. `deploy/railway/ci/run.mjs`
5. `deploy/railway/health-probe.test.mjs`
6. `docs/PHASE11.5.1-HEALTHCHECK-FIX.md`

No Dockerfile, workflow permissions/triggers, contract, live environment, application fee logic or production gateway changes. Exclude stale `docs/GIT-CHECKPOINT.md`, all `.checkpoint` artifacts, populated environments, credentials, databases, ledgers, logs and backups. Nothing is staged or published during this phase.

## Validation and readiness

Final local validation: **603 tests passed** — contracts 87, API 165, bot 121, wallet 199, deployment helpers 31 (including the six new regressions). All four application typechecks and builds passed; CI JavaScript syntax checks passed. Outputs were isolated under `.checkpoint/railway-health-fix-build`, not the live release. Existing Hardhat deprecation warnings remain; no final tests failed.

Credential/security review found zero source/history credential findings, zero sensitive-path/ignore-rule failures and an empty index. Independent protected signer comparison found zero matches across 228 eligible files. All 53 live runtime fingerprints, Mainnet/Testnet critical record digests and the complete AI ledger are unchanged. All three SQLite integrity checks are `ok`; the four-request AI budget is untouched. Existing databases, backups and recovery files were preserved. The prior tunnel outage remains separate and no service was restarted.

This local result verifies the HTTP correction against the actual gateway callback. It is **not** a successful new Linux container run or a new memory/OOM measurement. Recommendation: review this targeted correction, then separately approve publication and one manual validation run. Railway deployment remains NO-GO until Linux lifecycle/memory gates pass. Do not rerun the unchanged old commit expecting different Host behavior.
