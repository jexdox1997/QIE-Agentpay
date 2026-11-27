# Phase 6C — RPC reliability and Telegram notification recovery

Implemented 26 November 2026 against `feb726384c4d74aa9b29ad8189ae13eb1116b2b4` / `v0.6.0-cloud-ready`. Scope: audit F07/F08/F09. All changes remain uncommitted and inactive in the existing services.

**No populated database/environment was modified, service stopped/restarted, cloud polling enabled, resource created, contract redeployed, or public transaction signed/broadcast.** Contract tests execute only inside isolated EDR chain 31337. Telegram and RPC failure tests use mocks; the HTTP-throttling test uses a disposable loopback HTTP fixture. No real Telegram message was sent.

## Architecture

```mermaid
flowchart LR
    HTTP[Bounded API operation] --> Session[Pinned RPC session]
    Session --> Selection[Health and identity checks]
    Selection --> RPC4[Official Testnet RPC 4]
    Selection --> RPC5[Official Testnet RPC 5]
    Session --> Proof[Fresh state, receipt and canonical checks]
    Proof --> Index[SQLite event hints and scan cursor]
    Proof --> Queue[Durable notification outbox]
    Queue --> Reserve[Owner-fenced lease]
    Reserve --> Begin[Fresh consent and payment proof]
    Begin --> Send[One explicit Telegram send attempt]
    Send --> Result[Sent, retry, failed or ambiguous]
```

Public payment truth still comes from the existing contract/state/event/receipt verification. Outbox state, indexed hashes and submitted transactions are **not** payment confirmation. Prepared, unpaid, expired and verified paid states remain distinct. Wallet signing, exact-value calldata, deployment address, chain identity and Solidity payment logic are unchanged.

## 1. Runtime RPC failover

`ReliableRpc` manages the two official Testnet providers already configured by Phase 6B. Server configuration permits only the existing official RPC 4/5 URLs for chain 1983. Local Hardhat uses its original single-provider path; local-only compatibility is not enabled on Testnet.

### Identity and canonical evidence

Before accepting a replacement, half-open endpoint or expired identity validation, the API verifies:

- Chain ID **1983**.
- Contract runtime hash against the compiled interface.
- Successful deployment receipt, exact deployment transaction, contract address, deployment height and recorded block hash.
- Canonical deployment block and matching genesis identity.
- The previously accepted canonical checkpoint. At startup, an available persisted scanner checkpoint seeds this check.

The deployed identity remains contract `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`, deployment block **9943672** and the existing deployment transaction/anchor. No alternate chain or address configuration is introduced.

Each API operation receives a lazy RPC session. Its first blockchain read selects a verified endpoint, and all later business reads stay pinned there. A mid-operation failure never switches providers or replays the business operation. Selection may try at most two candidates before business reads begin. There is at most **one additional transient read attempt per session**, on that same pinned endpoint. After the transient retry budget is exhausted, later reads in that session fail without further upstream requests, even if monitoring catches individual errors.

EVM reverts, error code 3, unsupported methods, invalid contract code and identity mismatches are not treated as generic transport retries. No signing/broadcast RPC method is allowed through the managed provider. Native ethers HTTP throttle retries are disabled, so they cannot multiply the explicit application retry budget.

The session records block hashes from block reads, receipts and logs, rejects inconsistent hashes at the same height, and rechecks canonical anchors before publishing the result. It also checks the latest accepted process checkpoint before accepting another result. Known canonical disagreement freezes acceptance until both endpoints independently validate identity and agree at the disputed height. Agreement on a reorg changes the session epoch; older in-flight sessions cannot publish results from the prior epoch.

### Bounds and circuit behavior

- Shared Phase 6A RPC limiter: default **8**, including identity and postflight reads. A one-slot configuration remains supported; identity probes are sequential.
- Existing HTTP operation admission/deadline: default **16 concurrent operations / 20 seconds**, with no unbounded queue.
- Existing total work allowance: **120 guarded read calls** by default. Nested monitoring budgets charge the parent as well; they do not reset the allowance.
- Endpoint cooldown after transport failure: **10 seconds**. Healthy fallback remains selected; recovery is half-open and identity-verified.
- Identity cache: at most **60 seconds** for the currently selected healthy endpoint; replacement/half-open validation does not reuse that shortcut.
- Evidence limits: **32 distinct block anchors** per operation and **128 indexed logs** per page. Excess work fails closed.
- Transport timeouts remain bounded by RPC_TIMEOUT_MS. Cloud startup/readiness and existing HTTPS/authentication/rate limits remain in force.

Identity mismatches quarantine that endpoint for the process lifetime. A security investigation and separately approved restart are required before reusing it. Canonical disagreement is recoverable when both verified endpoints agree; it is not resolved by trusting whichever endpoint replies first.

No full API operation is retried automatically: preparations and DB transitions may already have completed before a late postflight failure. Notification reservation/dispatch uses recoverable states to handle that uncertainty. DB-only outbox result acknowledgements do not require an available RPC session, so an RPC outage cannot by itself prevent recording a known Telegram result.

These are RPC consistency checks, not a consensus light client or cryptographic state-proof verifier. They retain a trust dependency on the configured operators, especially when only one endpoint is available. Recent checkpoints are process-local; persisted scan anchors survive restart but can lag the head. Operators must not restart merely to bypass an unresolved disagreement.

## 2. Persistent event index and reorg recovery

`EventScanner` reads only the configured contract's InvoiceCreated/InvoicePaid logs, up to **25 confirmed blocks per page** by default. It validates event shape/address/range, canonical log block hashes and the range-end hash before/after the read. A page is committed with an atomic compare-and-set against its prior cursor **and hash**. Interrupted/concurrent scans cannot advance or resurrect a stale cursor after a rewind.

SQLite persists the page cursor and bounded receipt-hash hints. Hints survive process/database recovery and help avoid repeated discovery scans for known events. They are only candidates: `InvoiceChain.snapshot()` still re-reads state, receipt status, exact contract/invoice/merchant/amount/expiry/payer fields, log inclusion, canonical block and confirmations. Index presence never directly marks an invoice paid.

If the saved cursor's block is unavailable, scanning stops without moving it. If its hash changed, the scanner clears that deployment's indexed hints and rewinds to the deployment start for bounded replay. Invoice preparations, grants, submission history and delivery outcomes are preserved. Affected outbox rows are marked for review; a started send becomes ambiguous, an undispatched lease becomes pending, and sent history remains sent. There is no automatic duplicate/correction alert.

The bot has a separate, single-flight **30-second index tick**. It is independent of notification processing, so a long history page cannot consume an invoice's verification window. No timer starts while the cloud polling activation gate remains disabled. Operators can also invoke the authenticated `POST /internal/events/tick` with `{}`; no background scanner service or paid resource was created.

Initial catch-up can take time because progress is intentionally bounded. Invoice reads can still recover proofs from submitted hashes or bounded historical queries while the index catches up. The original full-history discovery fallback remains under the Phase 6A operation/work deadline; this phase does not claim every old invoice can be discovered in a single request.

## 3. Fair invoice monitoring

Monitoring uses a persistent, paginated cursor over authorized bot subscriptions, rather than loading every invoice. A request advances **one eligible invoice** before network verification. A failing invoice receives a 30-second retry delay, and the cursor moves onward; another invoice can be checked on the next request. Successful fresh reads clear the failure delay. Sent/ambiguous/failed outbox jobs are not continuously re-verified in the monitoring loop.

A per-invoice budget defaults to **15 seconds**, clipped to the parent deadline and a 60-read child allowance. This allows the previously observed multi-RPC Testnet proof work while keeping a slow invoice bounded. Independent event scanning uses the same bounded child budget in its own request. A lease reservation is not combined with monitor network work: when monitoring creates a ready job, the bot requests its lease in a separate HTTP operation. Thus a monitoring RPC failure cannot strand a newly reserved healthy alert in that same failed response.

There is no promise of instantaneous alerts at arbitrary scale. One invoice per monitoring call, retries/backoff, real RPC latency and the singleton worker determine throughput. This is a bounded small-MVP design; large installations need measured indexing/monitoring capacity and a later scheduling design.

Monitoring and begin-dispatch reads omit presentation-only transaction-attempt history. They still perform the full invoice/state/event/receipt/canonical proof checks and use hashes only as hints. A long list of unrelated failed/pending attempts therefore cannot consume the alert's verification budget after a valid payment proof is available. Public invoice reads retain their existing attempt-history response.

## 4. Durable notification state machine

The outbox has one job per invoice, keyed independently of worker lifetime. Payloads are derived from the current authorized invoice; credentials/signatures and Telegram descriptions/errors are not stored in attempt audit rows.

| State | Meaning and recovery |
|---|---|
| `pending` | Ready for lease acquisition, with no dispatch permission yet |
| `leased` | Reserved by an owner and unique lease token for 120 seconds; expiry is safely recoverable because dispatch has not begun |
| `sending` | A one-time begin transition authorized dispatch; crash/lease expiry is ambiguous, not an automatic retry |
| `retry` | A structured Telegram 429 rejection proves non-acceptance; retry after bounded/exponential delay |
| `sent` | Telegram returned a valid positive message ID and the result was recorded, or an operator explicitly recorded observed delivery |
| `failed` | Definitive 400/401/403/404 rejection or five retryable dispatch attempts exhausted; requires operator action |
| `ambiguous` | Timeout, transport error, unclassified/5xx result, unknown send result or expired started attempt; no automatic resend |
| `cancelled` | Delivery not currently permitted or deliberately suppressed; never an automatic resend of a previously dispatched alert |

Lease ownership and attempt tokens fence begin/result operations. Reservation, dispatch transition, outcome changes and manual reconciliation use atomic SQLite transitions. A stale owner cannot begin, acknowledge or cancel a newer owner's job. Duplicate acknowledgement of the same accepted attempt is idempotent. A late accepted response may resolve an ambiguous attempt only while its original token/owner still match; it cannot overwrite a newer attempt.

Immediately before dispatch, the API re-verifies current merchant authorization/chat binding and full canonical paid proof. A reorg, missing proof, changed grant or ownership loss prevents the Telegram call. Claim payloads explicitly say fresh verification is required and are not used as send instructions. The bot sends only the fresh begin response.

The notifier sends at most one unsettled Telegram request per instance, with a **15-second observation deadline**. An underlying request that ignores cancellation retains the send slot until it settles. Its timeout is recorded ambiguous, and a late valid result can still be acknowledged. Generation fencing prevents an older tick from clearing a newer tick's busy slot. No unbounded client retry loop or hidden resend follows a lost acknowledgement.

Explicit 429 rejections respect retry_after (bounded to one hour), a minimum/exponential delay and five automatic dispatch attempts. Other recognized 4xx rejections are terminal. Unknown network errors and 5xx are conservatively ambiguous; error-message text is never used to infer “definitely not sent.” Raw Telegram errors and credential-bearing data are neither returned nor logged.

### Delivery guarantees

**Exactly-once Telegram delivery cannot be guaranteed.** Telegram sendMessage has no application idempotency key, and an accepted message can be followed by a lost response. This design automatically recovers work known not to have started, retries explicit non-acceptance, and preserves uncertain attempts for review rather than blindly duplicating them.

A crash after API begin but before the actual HTTP send can still leave an ambiguous job even if no message was sent. The system cannot distinguish that from a crash after acceptance without external evidence. Likewise, a successful send plus lost outcome acknowledgement can require reconciliation if no late response is available. These cases now remain visible/durable instead of silently disappearing; they do not imply a guaranteed automatic resend.

## 5. Internal protocol and operator recovery

All endpoints below require the existing BOT_API_TOKEN and retain Phase 6A/6B origin, HTTPS/private-peer and rate policies. These credentials never go to the browser. Bodies are strict JSON, and IDs/owners/lease tokens are validated.

| Endpoint | Body / purpose |
|---|---|
| `POST /internal/monitor/tick` | `{}`; one bounded invoice-monitor step |
| `POST /internal/events/tick` | `{}`; one bounded confirmed event page |
| `POST /internal/notifications/claim` | `{owner:<worker UUID>}`; reserve at most one ready job, or monitor and report readiness |
| `POST /internal/notifications/:invoiceId/begin` | `{owner,lease}`; fresh consent/payment verification and one-time dispatch permission |
| `POST /internal/notifications/:invoiceId/result` | `{owner,lease,outcome,messageId?,retryAfter?}`; fenced outcome acknowledgement |
| `POST /internal/notifications/review` | `{after?:<invoice ID>,limit?:1..25}`; paginated ambiguous/failed/cancelled/reorg-review records |
| `POST /internal/notifications/:invoiceId/reconcile` | Explicit operator decision below |

The old unfenced `/ack` endpoint now returns `DELIVERY_PROTOCOL_REQUIRED`; an old empty-body claim is rejected. Do not mix an upgraded API with the old notification worker. Public invoice/payment APIs and merchant signing remain compatible.

Review responses include only invoice ID, state, attempt count, recorded message ID and review flag. They omit chat addresses, message text, owner and lease secrets. Use the returned invoice ID as the next `after` cursor. Never paste service tokens into shared terminals/logs or this documentation.

Reconciliation decisions:

- `mark_sent` requires an **observed positive messageId**. Verify delivery in the correct merchant conversation first; the API does not claim it independently queried Telegram history.
- `retry` requires `acceptDuplicateRisk:true`, even for a manually investigated failure. First check the conversation and whether an original request may still complete. Retry creates a new lease/attempt and still requires current consent plus verified payment at begin.
- `cancel` suppresses further attempts. It cannot recall an already in-flight Telegram request.
- `acknowledge_reorg` clears a review flag without reopening delivery or altering its historical sent/ambiguous outcome. Investigate the current canonical payment and any needed merchant communication separately.

Never clear legacy notification rows, directly set arbitrary jobs pending, or manually reuse a stale lease token. There is no safe automatic “not delivered” lookup for an ambiguous send. Operator-approved retries may intentionally carry duplicate risk; the application records that action rather than concealing it.

RPC recovery: wait for transient cooldown and verified fallback first. For disagreement, investigate both endpoints at the deployment/checkpoint heights; publication resumes only after agreement. Identity quarantine requires investigation and a separately approved restart. Do not weaken chain/code checks or change URLs to bypass the failure. Existing services were not restarted to test any recovery procedure.

## 6. Schema and migration considerations

Future approved API startup adds six tables: `notification_outbox`, `delivery_attempts`, `scan_cursors`, `event_hints`, `monitor_cursors`, and `monitor_failures`, plus bounded-work indexes. Existing invoice, grant, submission, notification and worker-lease tables remain intact. No existing populated DB was migrated during this task.

Legacy `notifications.sent` rows become terminal sent history; other claimed/sending rows become ambiguous with review required. They are never automatically re-enqueued. Legacy rows with incomplete event provenance retain empty proof references and require review; those fields are not used as paid proof. New outbox work also creates a conservative legacy notification fence, preventing older code from issuing a duplicate after an accidental rollback. Older code cannot recover the new queue and must not be used as a notification-recovery strategy.

The Phase 6B backup/restore inspector now recognizes all reliability tables and their primary keys/references. Tests verify WAL-consistent backup/restore preserves attempts, states, cursors, grants and deduplication fences. Restore is still **new-path only** and never overwrites a live database or sidecar. Follow the existing Phase 6B freeze/backup/new-target/verify/activate procedure under separate approval.

For activation: back up first, approve a coordinated API/bot maintenance window, drain old workers, migrate/verify a new target, then start the matching API and worker versions. Keep one authoritative DB and the singleton polling lease. A stale pre-upgrade backup can lose newer delivery outcomes and cause duplicate messages; do not restore it over current state. Older Phase 6B strict schema inspectors will reject the new tables, so a rollback needs a compatible bridge release or maintenance/reconciliation—not destructive down-migration.

Cloud defaults remain **CLOUD_MAINTENANCE=true** and **CLOUD_POLLING_ENABLED=false**. Local/global polling leases remain intact. Per-alert outbox fencing also protects against competing notification workers, but it cannot coordinate an unrelated client using a separate DB or Telegram token copy. Existing local/cloud handover procedures are still mandatory.

## 7. Configuration and operational limits

| Setting | Default / behavior |
|---|---|
| MONITOR_TIMEOUT_MS | 15000; validated 100..15000, clipped to the parent operation deadline |
| EVENT_SCAN_BLOCKS | 25; validated 1..25, lower for dense pages or measured RPC latency |
| OPERATION_TIMEOUT_MS | Existing 20000 default, maximum 30000; not increased here |
| MAX_RPC_CONCURRENCY | Existing shared default 8, including probes/retries/postflight; configuration 1 remains valid |
| MAX_RPC_CALLS_PER_OPERATION | Existing default 120; nested work also charges this budget |
| RPC cooldown / identity cache | 10 seconds / 60 seconds; replacement and half-open probes revalidate identity |
| Outbox lease | 120 seconds; undispatched expiry recovers, started expiry becomes ambiguous |
| Telegram observation window | 15 seconds; unresolved physical request remains fenced |
| Event tick / proof-failure delay | 30 seconds / 30 seconds |

Only configuration templates and prepared Render configuration were updated. No populated environments changed. Render maintenance/polling safety defaults were preserved. No dependency packages or lockfiles changed.

Monitor disk space, queue age, ambiguous/failed counts, per-invoice failure delays, event-cursor lag, readiness, RPC cooldown/disagreement and backup health. Queue/audit/index data grows over time; this phase does not delete delivered history or introduce a retention purge. Backfill throughput, real cloud-region latency and RPC-provider behavior need approved Linux/cloud acceptance; the Phase 6B deployment blockers remain.

## 8. Validation results

| Component | Typecheck | Build | Tests |
|---|---|---|---|
| API | PASS | PASS | **150 passed, 0 failed** |
| Bot | PASS | PASS | **38 passed, 0 failed** |
| Web | PASS | PASS | **196 passed, 0 failed** |
| Contracts | PASS | PASS | **77 passed, 0 failed** |

**461 passing tests** (baseline 423). The contract suite includes the complete isolated invoice-to-payment integration, merchant authorization, exact-value payment, canonical receipt failure, restart recovery, and lost Telegram acknowledgement without duplicate delivery. The missing-receipt notification expectation now verifies isolation/no alert instead of requiring the entire monitoring batch to throw; receipt/payment proof tests still fail closed. A SQLite lock-wait regression verifies rollback instead of committing an outbox enqueue after its operation deadline.

The final source/history security scan reported zero secret findings and zero sensitive paths across 145 eligible files. Git whitespace checks passed; nothing is staged, committed or pushed. Cloud maintenance remains enabled and cloud Telegram polling remains disabled.

Additional coverage includes verified runtime replacement, chain/code/deployment/genesis disagreement, pinned mid-operation failure, explicit retry cap, half-open recovery, hanging read deadlines, parent/child budget accounting, native HTTP retry suppression, canonical changes/reorg agreement, one-slot configurations, persistent checkpoint seeding, lease crash/handover/stale acknowledgements, retry exhaustion, ambiguous manual risk acknowledgement, legacy migration, backup recovery, scan interruption/CAS/rewind, pagination fairness, consent loss, late send responses and interleaved notifier ticks.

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
```

`hardhatMainnet` is explicitly the in-memory EDR network with chain ID **31337**, not a public network. No existing Hardhat node is reset/accessed. The pre-existing non-failing Hardhat network.connect deprecation warning remains. Real QIE RPC failover, real Telegram timeout behavior and actual Linux/cloud execution were not exercised against production services; mocks/local fixtures prove the application logic, not provider availability or an exactly-once external guarantee.

## 9. Files changed

- New: `apps/api/src/rpc-reliability.ts`, `apps/api/src/invoices/reliability-store.ts`, `apps/api/src/invoices/event-scanner.ts`, `apps/api/test/reliability.test.ts`, this report.
- API wiring/security: `src/app.ts`, `src/server.ts`, `src/cloud-server.ts`, `src/security.ts`, `src/blockchain/service.ts`, `src/config.ts`.
- Invoice proof/index/outbox: `src/invoices/chain.ts`, `src/invoices/service.ts`, `src/invoices/routes.ts`; backup compatibility: `src/storage.ts`.
- API templates: `.env.example`, `cloud.env.example`; HTTP workflow regression: `test/security.test.ts`.
- Bot: `src/api.ts`, `src/notifications.ts`, `src/worker.ts`, `test/notifications.test.ts`.
- Integration expectations: `apps/contracts/test/phase5.test.ts` only; Solidity/payment logic and deployed records are unchanged.
- Prepared `render.yaml`: adds bounded monitor/page parameters; does not enable deployment or cloud polling.

## 10. Remaining risks and required approvals

1. Approve a coordinated API/bot upgrade, consistent backup, data migration and restart before activating this protocol. None was performed here.
2. Review legacy ambiguous claims manually; never reset them en masse. Decide whether to confirm observed delivery, suppress, or explicitly accept duplicate risk for a retry.
3. Investigate reorg/disagreement review flags and preserve delivery history. Telegram cannot undo an earlier alert after a deep reorg.
4. Complete Linux/Render validation, actual proxy/disk/URL configuration and cloud-region RPC latency tests. This phase creates no resources and changes no live configuration.
5. Plan queue/index capacity, metrics/alerts and off-host encrypted backups. SQLite remains single-API storage; in-memory rate/circuit limits are not a distributed multi-replica design.
6. Treat the RPC operators and Telegram transport as external trust/availability dependencies. Exactly-once external delivery and irrevocable finality are not guaranteed.

**Phase 6C is complete as a local implementation and automated verification milestone. Stop here and wait for approval before Phase 6D, deployment, restart, database migration, public transactions, commit or push.**
