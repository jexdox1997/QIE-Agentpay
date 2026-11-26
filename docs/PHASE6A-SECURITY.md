# Phase 6A — Production API security hardening

Implemented and verified on 26 November 2026 against checkpoint `96b86ec305f2941b7420a31a4d594f74029a235b` / `v0.5.0-testnet-mvp`. Scope: audit findings F02, F03 and API security controls. This is not a cloud deployment or a production-readiness approval.

## Scope and preserved boundaries

The API now applies route-specific abuse limits, bounded operation/RPC work, independently validated transaction hints and conservative preparation quotas/cleanup. It retains strict input schemas, BOT_API_TOKEN authentication, merchant signature verification, exact-value unsigned transaction construction, chain/runtime-code checks and receipt/event/canonical-block verification.

No payment smart contract, deployed address, chain identity, fee-selection algorithm or wallet signing implementation was changed. No populated environment file was edited. No existing database was opened for migration or cleanup by this work; tests use in-memory/temporary databases. No restart command was issued, no service was deliberately stopped, and no new public transaction, deployment, commit or push was performed. New behavior must be activated only during a separately approved restart/deployment.

## Files changed

| File | Change |
|---|---|
| `apps/api/src/security.ts` (new) | Fixed-window route/IP limits; bounded bucket storage; explicit proxy ranges; IPv6 grouping; security headers; operation scopes; shared RPC admission limiter |
| `apps/api/src/app.ts` | Apply security middleware and proxy policy; wrap network/balance operations; consistent Retry-After errors |
| `apps/api/src/blockchain/rpc.ts` | Apply shared RPC concurrency/deadline/work guards to read-only HTTP requests |
| `apps/api/src/config.ts` | Validate bounded security settings and explicit proxy IP/CIDR configuration; require HTTPS public origin in production |
| `apps/api/src/server.ts` | Wire one shared limiter into both RPC transports and configure the API security budget/preparation policy |
| `apps/api/src/invoices/chain.ts` | Bound provider reads; validate observed hint hash, chain, destination, sender/value/calldata; prove absence for cleanup |
| `apps/api/src/invoices/routes.ts` | Bounded endpoint wrappers; case-sensitive/strict route matching; authenticated maintenance route |
| `apps/api/src/invoices/service.ts` | Quotas, verified-record preservation marker, sequential hint reads, validated submissions and bounded maintenance |
| `apps/api/src/invoices/store.ts` | Additive protection table/indexes, atomic quota admission, idempotent capacity checks and guarded cleanup/write operations |
| `apps/api/.env.example` | Document non-secret security defaults; existing populated environment files are unchanged |
| `apps/api/test/invoices.test.ts` | Make the unknown-hash fixture explicitly return no observed transaction |
| `apps/api/test/security.test.ts` (new) | Thirty-two additional security and legitimate-flow regression tests |
| `docs/PHASE6A-SECURITY.md` (new) | This implementation, validation and activation report |

No dependencies or lockfiles changed. The contract build regenerated the exported interface without a substantive source difference. Ignored `phase6a-check.log` files contain check output and are not release source. The previously excluded `docs/GIT-CHECKPOINT.md` review artifact remains untracked and unrelated to Phase 6A.

## Public endpoint rate limits

Limits are per effective client IP, per API process, in 60-second fixed windows. All non-static/non-health routes also share a 300-request/minute per-client ceiling. Read aliases share the same bucket, as do diagnostic variants. Failed requests count, and authentication does not bypass abuse limits.

| Category | Endpoints | Requests/minute/client |
|---|---|---:|
| Preparation | `POST /api/invoices/prepare` | 40 |
| Reads | Invoice/details/status/payment, invoice config, network and wallet balance GETs | 120 combined |
| Tracking | `POST /api/invoices/:id/transactions` | 30 |
| Estimation | `POST /api/invoices/:id/estimate` | 12 |
| Diagnostics | Provider diagnostics and local compatibility probes | 4 combined |
| Authorization | Notification authorization and other non-GET public requests | 20 |
| Internal service operations | Authenticated notifications and maintenance | 120 combined |

`/health` and static `/wallet` files do not trigger RPC rate accounting. They retain security headers. Unknown routes are not an unlimited API bypass. Routing is case-sensitive and strict so alternate spelling cannot move a real endpoint into a weaker category.

IPv4-mapped addresses are normalized; IPv6 clients share a /64 bucket to reduce address-rotation bypass. The rate-key map has a hard 10,000-entry ceiling, expires old buckets and fails closed for new keys when full. It does not evict live clients to admit arbitrarily many new buckets. Response shape stays `{error:{code,message}}`; 429 replies have `Retry-After` and `Cache-Control: no-store`, without returning IPs, credentials or internal endpoints.

The route defaults are centralized in `defaultRates`; `createApp` supports typed overrides for tests/controlled integrations. They are not silently inferred from a client header or environment string. Any operational tuning should be reviewed against measured traffic.

## Bounded RPC work and operation deadlines

The server creates one RPC limiter shared between the network/balance client and invoice provider. Defaults:

- **8 concurrent upstream read operations**, with no unbounded waiting queue.
- **16 concurrent API operations**, also without a waiting queue.
- **20 seconds per API operation**, distinct from the existing individual transport timeout.
- **120 guarded provider/client read calls per operation**, bounding sequential historical scans and diagnostic work.

Operation context uses AsyncLocalStorage and an absolute deadline. Each guarded RPC read checks the context before starting and after returning. Store mutations also check it. An expired operation cannot resume after a delayed request and create a preparation, add a hint, authorize alerts, delete a row or claim a notification. Responses are emitted only after the operation wrapper succeeds; late completion cannot write a second response.

Capacity exhaustion returns sanitized 503 (`SERVICE_BUSY` or `RPC_BUSY`); excessive work returns 503 (`RPC_BUDGET_EXCEEDED`); operation expiration returns 504 (`OPERATION_TIMEOUT`). Busy replies include `Retry-After: 2`. The existing individual RPC deadlines and read-only transport restrictions remain in place.

Crucially, timeout does not release a slot while its underlying work is still unresolved. JavaScript promises cannot reliably cancel every ethers/provider implementation. Keeping those slots occupied prevents a timeout flood from spawning unlimited abandoned requests. Existing transport timeouts normally settle them; a broken, permanently hung transport can exhaust capacity and require operational recovery. New reads and writes from an expired scope are rejected even if its promise later resumes.

Stored transaction attempts are read sequentially rather than fanning all 20 hints out into the shared pool. Receipt fallback requests inside ethers can add sequential wire calls to a high-level read; the work counter counts guarded API read calls, while the held slot bounds that read's upstream lifetime. No fee algorithm or transaction submission method was added or changed.

These controls are asynchronous I/O budgets, not hard CPU preemption. Synchronous SQLite work, a blocked event loop or an operating-system stall can delay timer delivery. Absolute timestamp checks still reject subsequent writes once the deadline has elapsed. Edge connection/body limits, process monitoring and load testing remain necessary.

## Transaction-hint validation and capacity protection

Before a hint can consume SQLite tracking capacity, the API:

1. Validates the request shape, invoice ID/hash and `create`/`pay` kind.
2. Loads the locally prepared invoice and checks its deployment identity.
3. Verifies the configured RPC chain and contract runtime code.
4. Retrieves the transaction independently from that RPC and requires the returned hash to match the requested hash.
5. Requires the configured chain ID and contract destination, exact expected ABI calldata (including merchant, amount and expiry for creation), exact native value, and the merchant as creation sender. Extra/trailing calldata is rejected. Payment may be submitted by any customer, as allowed by the contract.
6. Rechecks chain/code before storing the validated hint.

Unknown transactions return **202, `tracked:false`, `confirmed:false`** and consume **no** tracking slot. This accommodates wallet/backend RPC propagation differences without persisting arbitrary hashes. A client may explicitly resubmit the same hash after propagation; doing so never sends a blockchain transaction. Existing history/event discovery remains available when no hint was stored. Observed but mismatched transactions return sanitized **422 `INVALID_TRANSACTION_HINT`**, also without consuming capacity.

Valid observed hints return **202, `tracked:true`, `confirmed:false`**. Duplicate submissions are idempotent, including at the 20-hint capacity boundary. Capacity exhaustion is a controlled **409 `TRACKING_CAPACITY`**, not a generic 500. Receipt failure/pending/confirming distinctions remain separate from payment proof. Relaying a valid public transaction hash does not confer merchant authority or establish a paid invoice: the existing full state/event/receipt/canonical-confirmation checks still determine status.

This is independent validation rather than a new wallet-login requirement; it preserves the existing noncustodial MetaMask workflow and BOT_API_TOKEN model. Someone can still relay genuine on-chain attempts belonging to the same invoice. Those attempts require matching real transaction data rather than arbitrary hash strings. The 20-slot bounded history and public metadata remain product limitations; a future authenticated merchant-management/history design can refine this without weakening receipt checks.

## Preparation quotas and retention

Admission is atomic under SQLite `BEGIN IMMEDIATE` and applies to preparations without a persisted verified-record marker:

- Default **10,000 globally** per database.
- Default **100 per merchant** per database.
- Quota rejection returns **429 `PREPARATION_QUOTA`** and leaves existing records and payment functionality intact.

Once a read verifies an on-chain invoice and matches its local metadata, the store adds an immutable preservation marker in `invoice_security`. Verified rows no longer consume the unverified-preparation quota and cannot become cleanup candidates even if later RPC reads fail or state is unavailable. Existing pre-Phase-6A rows are treated conservatively until read; a fresh nonzero chain state also prevents cleanup regardless of marker age.

There is **no automatic destructive timer or startup cleanup**. Cleanup is an explicitly invoked, BOT_API_TOKEN-authenticated `POST /internal/preparations/cleanup`, with JSON `{}` or `{after:"<last returned bytes32 cursor>"}`. A call examines at most ten candidates and returns `examined`, `removed`, and `nextCursor`. It is subject to internal rate limits, operation deadlines and RPC budgets. Cursor pagination avoids repeatedly scanning the same protected candidates. No maintenance call was made against a real database during implementation.

A row is eligible only when all of the following hold:

- Expired for more than **seven days** by server time (configurable retention has a minimum of seven days).
- No Telegram chat subscription and no notification authorization grant.
- No submitted hashes, notification claim or verified-record marker.
- Matches the configured chain and contract.
- Fresh successful chain/code verification, latest block time past the invoice expiry, and **both latest and pending contract status calls return missing**.
- Final SQL deletion rechecks the local exclusion predicates, and the operation is still within its deadline.

Active, unpaid, paid or expired **on-chain** invoices are never cleanup candidates when their state is observed. A pending creation or unavailable/unsupported RPC proof fails closed. The contract cannot accept a new creation with an expiry already behind chain time; this is why local expiry alone is insufficient but the additional on-chain absence/time checks support conservative deletion. A failure later in a cleanup page can leave earlier eligible removals completed; cleanup is bounded and idempotent, not an all-page transaction around network calls.

On a future approved application start, schema changes are additive: `CREATE TABLE IF NOT EXISTS invoice_security` and indexes for expiry/submitted-invoice lookup. No existing tables are dropped, no database files are removed, and no grant/payment data is rewritten. Take a WAL-consistent backup before that restart. Verified, subscribed, granted or submitted records have no automatic retention deletion; long-term storage/privacy policy remains future work.

Public preparation is not merchant ownership proof. Quotas bound storage but can still be exhausted by abusive clients using public merchant addresses. Route/IP limits reduce this; authenticated ownership-aware quotas and distributed edge controls are future improvements. Operators must not solve quota pressure by deleting active or granted invoices.

## Proxy trust, HTTPS, headers and origin policy

`TRUST_PROXY_CIDRS` defaults to empty, so arbitrary `X-Forwarded-For` and `X-Forwarded-Proto` headers are not trusted. Only explicit IP addresses or nonzero CIDR ranges are accepted; booleans, hop-count shortcuts, invalid prefixes and blanket `/0` trust are rejected. Express determines the effective client using this allowlist. Never copy a guessed cloud range into this setting: verify the actual ingress network and ensure it replaces/sanitizes client-supplied forwarding headers and blocks direct ingress paths that bypass it.

All responses receive self-only CSP (including `frame-ancestors 'none'` and `form-action 'self'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, a camera/microphone/geolocation Permissions-Policy and `no-store`. The CSP was already self-only on the wallet; no extension/signing API, external script or unsafe inline allowance was added.

With `NODE_ENV=production`, WEB_ORIGIN must be HTTPS, requests must have a trusted HTTPS context, and successful HTTPS responses include HSTS for one year. Local development remains HTTP-compatible with `NODE_ENV=development`. The production health-check path is also subject to HTTPS policy; cloud health-check routing/TLS forwarding must be validated before deployment rather than globally trusting forwarded headers.

POST Origin must exactly match the configured web origin when present; `Origin: null`, other origins and malformed alternatives are rejected. Non-browser clients with no Origin still require service authentication where applicable. No wildcard CORS or browser access to BOT_API_TOKEN was introduced. The supported signing interface remains same-origin; separate-origin hosting is still a separate design/configuration task.

## Configuration for a future approved restart

Only the template was updated. No populated environment values were changed.

| Setting | Default | Validated bounds / deployment requirement |
|---|---:|---|
| NODE_ENV | `development` | `development`, `test`, `production`; production requires HTTPS WEB_ORIGIN and trusted HTTPS ingress |
| TRUST_PROXY_CIDRS | empty | At most 16 explicit IP/CIDR entries; no `/0`, booleans or hop counts |
| OPERATION_TIMEOUT_MS | 20000 | 100–30000; keep below browser/bot deadlines with response headroom |
| MAX_ACTIVE_OPERATIONS | 16 | 1–64 per process; no waiting queue |
| MAX_RPC_CONCURRENCY | 8 | 1–32 shared across API RPC transports |
| MAX_RPC_CALLS_PER_OPERATION | 120 | 10–500 guarded read calls |
| PREPARATION_GLOBAL_QUOTA | 10000 | 1–100000 unverified preparations |
| PREPARATION_MERCHANT_QUOTA | 100 | 1–10000 unverified preparations per merchant |
| PREPARATION_RETENTION_DAYS | 7 | 7–365; explicit maintenance only |

Existing RPC_TIMEOUT_MS still controls individual transport timeouts. Preserve chain 1983, the current deployment identity, WEB_ORIGIN, BOT_API_TOKEN and credentials. Do not enable local Hardhat compatibility on Testnet. Public signing origin must stay aligned with the API's existing same-origin policy.

**Cloud startup is not ready merely by setting these variables.** The existing Testnet launchers still pin loopback/public-origin/storage values (audit F01); `NODE_ENV=production` with that HTTP origin will intentionally fail validation. Production launch-profile, persistent storage, HTTPS link separation and cloud health configuration remain approval-gated later work. No restart command is executed or requested by this report.

## Validation results

| Component | Typecheck | Build | Tests |
|---|---|---|---|
| API | PASS | PASS | **91 passed, 0 failed** (59 existing + 32 new) |
| Contracts | PASS | PASS | **77 passed, 0 failed** |
| Telegram bot | PASS | PASS | **27 passed, 0 failed** |
| Web signing interface | PASS | PASS | **196 passed, 0 failed** |

Total: **391 passing tests**, none skipped in the API/bot/web summaries. The full contract suite includes the complete Phase 5 in-memory invoice-to-payment integration using real contract execution and receipt proofs. The new HTTP workflow regression separately exercises preparation, scoped merchant consent, unsigned creation tracking, exact-value customer payment intent, rejection of incorrect value, proof-based paid status and notification deduplication under the new API controls. Telegram transport is mocked; no message was sent.

Additional tests cover rate window reset, alias sharing, rejection accounting, fixed key capacity, untrusted forwarded headers, explicit proxy handling, IPv6/mapped-address normalization, HTTPS/header/origin policy, admission/concurrency saturation, unresolved upstream slots, operation/work deadlines, prevention of late writes and new reads, wrong-chain/destination/sender/hash/calldata/value/expiry hints, idempotence, atomic quota rejection, retention boundaries, protected records and failed/latest/pending cleanup proofs.

Commands executed from the repository root, with contract tests forced to the isolated simulated network:

```powershell
npm.cmd --prefix apps/api run check
npm.cmd --prefix apps/bot run check
npm.cmd --prefix apps/web run check
npm.cmd --prefix apps/contracts run build
npm.cmd --prefix apps/contracts run typecheck
Push-Location apps/contracts
node node_modules/hardhat/dist/src/cli.js --network hardhatMainnet test nodejs
Pop-Location
```

Despite its configuration name, `hardhatMainnet` here is explicitly in-memory EDR chain **31337**, not a public network. No running local chain is reset or accessed. Tests simulate contract transactions only within that isolated chain. A pre-existing non-failing Hardhat `network.connect()` deprecation warning remains. Initial test-only TypeScript annotation errors were corrected; final checks above all passed.

## Remaining limitations and next approval boundary

- Rate buckets, operation admission and RPC slots are process-local. Multi-replica deployment needs coordinated edge/shared limits; this phase adds no Redis or horizontal-scaling architecture.
- IP grouping can affect shared-NAT users. Fixed windows permit bursts across window boundaries. Public quotas and valid-hash relaying are abuse controls, not merchant login or a full botnet defense.
- RPC endpoints still have startup-only failover. A large history scan can deliberately hit the work/time budget and return a retryable error instead of claiming unverified payment truth. Durable indexing and verified runtime failover remain later work.
- Unknown wallet/backend transaction propagation returns untracked 202. Until a hint is observed/resubmitted, receipt discovery may need history scans. No automatic transaction resubmission is introduced.
- Conservative cleanup is manual/authenticated and intentionally retains subscribed, submitted, granted and verified rows. Disk monitoring, backups, restore drills, longer-term retention and privacy policy remain necessary.
- Notification delivery still favors avoiding duplicates over guaranteed delivery; the Phase 6 durable-outbox/reconciliation finding is not fixed here.
- Hard deadlines cannot forcibly interrupt synchronous SQLite/CPU stalls or every upstream implementation. Unsettled work retains capacity and fails closed.
- Real MetaMask Testnet acceptance was not repeated: doing so would require an approved service restart and, for transactional E2E, explicit transaction approval. Automated checks passed without altering the deployed flow.
- Contract-tooling development advisories from the Phase 6 audit are unchanged; no dependency update was mixed into this security change.

Phase 6A stops here. No cloud deployment, database cleanup, service restart, commit/push, new blockchain transaction or further Phase 6 implementation is authorized by completion of these tests.
