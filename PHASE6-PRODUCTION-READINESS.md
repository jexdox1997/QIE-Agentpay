# Phase 6 — Production readiness and cloud deployment audit

Audit date: 26 November 2026. Scope: the current working tree, local Git history, application and contract sources, tests, package manifests/locks, and existing README and `docs/` guidance. This is an audit and deployment plan, not authorization to deploy or change production behavior.

## Decision

**Not ready for an unrestricted public launch.** The working Testnet application is a useful hackathon demonstration, but its current launch profiles, abuse controls, storage operations and notification delivery need small, reviewed production changes first. **Mainnet is a separate NO-GO.** No finding below requires replacing the existing noncustodial payment model.

The user reports successful manual MetaMask Testnet deployment, invoice creation, payment, direct merchant settlement, notification authorization and automatic notification. This audit accepts that as manual evidence; it did not repeat those public transactions. Automated tests verify the corresponding behavior on an isolated in-memory chain. Native QIE Wallet has not received the same confirmed public-Testnet end-to-end acceptance in the supplied evidence.

Only this report was intentionally added as a source/documentation change during the audit. Checks regenerated build outputs and created ignored `phase6-*.log` files. No implementation, dependency, credentials, database, deployment authorization or network configuration was intentionally changed. No services were restarted. No public transaction, deployment, Telegram message, webhook registration or Git push was performed.

## 1. Current implementation and architecture

| Component | Implemented | Production qualification |
|---|---|---|
| Contracts | Immutable native-QIE invoices; merchant-only creation, exact-value payment, expiry/duplicate protection, direct settlement, reentrancy guard | Unit/integration tested; no independent professional audit or formal verification established |
| API | Express/TypeScript; strict invoice inputs; unsigned preparation; chain reads, simulation/estimation, verified receipts/events; shared-token bot routes | Local-oriented startup; no rate limits or durable event index; synchronous SQLite |
| Signing interface | Static TypeScript bundle served at `/wallet/`; QIE Wallet preferred, MetaMask alternative; explicit connect, preview and approval; chain/account/code/state/balance guards | Same-origin deployment fits existing code; public HTTPS origin needs a production profile |
| Telegram bot | Deterministic invoice/status/payment commands; merchant signature authorization; verified-payment notifier | Long polling only; singleton requirement; durable deduplication favors avoiding duplicate alerts over guaranteed delivery |
| Storage | Separate persistent local Testnet SQLite file; preparations, submitted hashes, grants and notification state | Must move to a real persistent cloud mount through a reviewed migration; no operational backup/restore workflow |
| Deployment safety | Testnet-specific guards, preflight and saved verification records | Keep deployment tools and the deployment wallet entirely outside application runtimes |
| AI | No implemented model-backed functionality found | Branding/vision gap if submission claims an AI assistant |

The configured Testnet identity is chain **1983**, contract `0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4`, deployment start block **9943672**, with official RPC 4 and RPC 5 available in the Testnet profiles. The application, bot and wallet must agree on this identity. Preserve existing deployment records and both local and Testnet databases.

There are four independent npm projects, not a root npm workspace. The web bundle is a sibling of the API and is served through a relative filesystem path in `apps/api/src/app.ts`. Preserve the repository layout when building and running it.

Existing documentation was reviewed as implementation history: root README; package READMEs; `docs/PHASE5.md`, Testnet deployment/readiness/end-to-end/funding/fee/alert documents; and wallet connection, fee, diagnostics and local-compatibility guides. Older snapshots (for example an unpaid invoice or blocked RPC) are historical and do not override the user's latest successful Testnet acceptance. The repository has no root production deployment manifest or CI workflow establishing a release gate.

## 2. Prioritized findings

Severity describes impact in a public deployment, not an assertion that exploitation has occurred. P0 means resolve before public exposure; P1 means before describing the service as reliable production infrastructure.

| ID | Priority / severity | Evidence and impact | Required next step |
|---|---|---|---|
| F01 | P0 / deployment blocker | `apps/api/src/testnet-server.ts` overwrites HOST, PORT, WEB_ORIGIN and DB path with loopback/local values; bot `testnet-main.ts` overwrites API_BASE_URL with loopback. Render configuration alone cannot fix these launchers. | Add a validated cloud Testnet profile that retains chain/deployment verification, honors Render PORT, binds `0.0.0.0`, and accepts approved storage/public-origin settings. |
| F02 | P0 / high availability and abuse | Public prepare, transaction tracking, estimate, diagnostics and read routes have no rate limits, quotas or bounded concurrency. Preparations create persistent records; reads can generate substantial RPC traffic. | Add route-specific limits, global RPC/concurrency budgets, preparation retention/quota policy and edge abuse controls. Configure proxy trust precisely before relying on client IPs. |
| F03 | P0 / high tracking integrity and availability | Unauthenticated `/transactions` accepts hints; `InvoiceStore.submit()` caps at 20 hashes per invoice. An attacker who knows an invoice ID can fill its hint slots. This cannot forge a paid proof, but can disrupt tracking and drive scans. | Authenticate/authorize tracking writes or independently validate and bound accepted hints; ensure rejected/unrelated hashes cannot exhaust legitimate capacity. |
| F04 | P0 / data loss | Default Render filesystems are ephemeral; current DB path is inside the application tree. Grants, chat routing and deduplication cannot all be reconstructed from blockchain events. | Persistent disk, WAL-consistent off-host backup, restore drill and explicit migration/cutover plan before receiving public invoices. |
| F05 | P0 / release reproducibility | Only 38 files are tracked in the inspected local repository; substantial working code, including `apps/web/`, invoice modules and docs, remains untracked. | Review the intended release contents and prove a clean-checkout build. A later approved commit/release must include needed code without secrets/data. Nothing was staged or pushed here. |
| F06 | P0 if private API addressing is used / broken public links | `apps/bot/src/api.ts` constructs signing links from API_BASE_URL. A Render internal API hostname would become a non-public Telegram signing link. | Separate the public signing origin from the bot's internal API origin and validate generated HTTPS links. This separation is proposed, not currently implemented. |
| F07 | P1 / high notification reliability | Store claim is an irreversible `INSERT ... state='sending'` before delivery; notifier never retries ambiguous sends. Crash after claim, failed send, or lost claim response can permanently lose alerts. | Design a durable outbox with leases, explicit ambiguous state, reconciliation and carefully classified retries. Keep duplicate prevention; do not promise exactly-once external delivery. |
| F08 | P1 / high availability at growth | Notification claims enumerate all invoices, including previously claimed ones, and re-read chain proofs. One failing invoice can abort the batch. Proof recovery can scan every 1,000-block page from deployment, with no durable cursor. | Filter/paginate eligible outbox work; isolate per-invoice failures; persist canonical event indexing/cursors with reorg reconciliation and bounded recovery. |
| F09 | P1 / RPC availability | Testnet startup selects and verifies an endpoint, but the running API keeps one provider. Backup selection is not automatic runtime failover. | Bounded retries, operation deadlines, circuit breaker/health-aware read failover; verify chain, code and canonical anchors before accepting replacement-node evidence. |
| F10 | P1 / operational safety | No CI/release manifest, Linux clean-build proof, readiness endpoint, service metrics/alerts, tested rollback or restore runbook. `/health` reports process liveness only. | Add reproducible CI and deployment configuration after approval; readiness with bounded checks; latency/RPC/outbox/disk alerts and rollback drills. |
| F11 | P1 / privacy and API hardening | Invoice IDs are discoverable on-chain; read APIs expose descriptions and authorization-related message content. Origin filtering is not user authentication. | Document public metadata; avoid personal information in descriptions; add retention, privacy policy and authenticated merchant management before offering private metadata. |
| F12 | P1 / development dependency advisory | Five high-severity package findings in the contract tooling trace to one Zod advisory, detailed below. | Track upstream compatible remediation; do not blindly apply npm's suggested major-version changes/downgrades. Keep tooling isolated from runtime and untrusted validation workloads. |
| F13 | P1 / product acceptance | AI features are absent; native QIE Wallet public-Testnet E2E acceptance is outstanding. | Correct submission claims or implement a separately approved bounded AI feature; complete native-wallet release testing. |

## 3. Security review

### API authentication, input handling and CORS

Good existing boundaries:

- No API or bot signs payments or collects user private keys. Preparation is explicitly distinct from confirmed on-chain creation; submitted hashes are hints, never payment confirmation.
- Strict Zod schemas, checksum/address and bytes32 validation, bounded descriptions/expiry, precise decimal-to-wei conversion, strict JSON with an 8 KB limit, and parameterized SQLite statements reduce common input/injection risks.
- Internal notification claim/ack routes require BOT_API_TOKEN, checked with timing-safe comparison; bot-originated notification chat association also requires that credential. Keep this token distinct from the Telegram bot token and deployment key.
- POST requests with a supplied Origin must match WEB_ORIGIN. No permissive wildcard CORS policy was found. Keeping API and web on one HTTPS origin avoids introducing cross-origin complexity.
- The wallet page has a restrictive self-only CSP, no frame embedding, `nosniff`, and text-based rendering of messages. The static route serves the web build, not the repository or database directory.

Public preparation is currently unauthenticated by design. A missing Origin is allowed for bot/server clients, and any non-browser client can set Origin itself. This policy cannot replace authorization, rate limiting or account ownership. Do not put BOT_API_TOKEN in the browser to solve public-route access. Public read access may be appropriate for payment links, but public mutation needs a deliberate abuse/ownership model.

Add production security headers consistently across responses: HSTS after HTTPS/domain validation, Referrer-Policy and an appropriate Permissions-Policy. Test CSP against both supported extensions rather than relaxing it globally. Use explicit allowed origins if the web is later split out; cross-origin hosting also needs corresponding frontend API-base and CSP changes. Production origins should require HTTPS; localhost HTTP remains development-only.

The server's `requestTimeout`/`headersTimeout` constrain incoming request handling, not the lifetime of all asynchronous RPC work inside a handler. Individual RPC calls have timeouts, but repeated calls and historical scans have no overall operation deadline. A timed-out client does not imply cancelled background work. Add bounded server-side execution and cancellation where supported.

### Notification authorization

The merchant signs a specific message binding chain, contract, invoice and subscription. The backend recovers and checks the merchant address and only enables a bot-associated subscription with the expected deployment context. This is a signature authorization, not a transaction, and does not allow the bot to move funds. Existing tests cover incorrect merchant/signature/deployment context and grant state.

No new unauthorized-payment path was identified. Persisted grants and exact-message replays are scoped to the same invoice/subscription; this is not a general wallet session. For production management, add a documented revocation/rotation policy and consider expiring challenges. Never log signatures, full authorization messages, chat IDs or shared credentials. A Telegram chat association may originate outside a private chat; decide whether group-based invoice commands/alerts should be allowed and explain disclosure to merchants.

### Contract and wallet boundaries

The contract uses merchant authorization for creation, exact native value, expiry and paid-state checks, direct settlement and reentrancy protection. Tests exercise incorrect payment, duplicates, expiry and failed settlement. A merchant contract that rejects native payment causes the transaction to revert rather than leaving an invoice falsely paid. Gas and failed-payment UX remain user concerns.

The contract is immutable and has no application-controlled recovery/pause mechanism. Disabling the hosted app would not stop direct contract calls. No independent contract audit, economic/security review, fuzzing campaign or formal proof is claimed by this report. Mainnet needs that additional assurance.

Browser transaction approval remains mandatory. Chain/account selection, code verification, simulation, fee/balance checks and fresh state validation must survive all production work. API compromise can mislead a browser, so preserve the browser's independently checked chain/contract/calldata constraints and trusted deployment metadata. EIP-6963 wallet identity is provider-discovery metadata, not cryptographic certification of an extension.

### Secrets and source exposure

The local scan covered 38 tracked files, all three reachable local commits and 115 eligible working files. It looked for sensitive tracked paths, literal key/token patterns and private-key headers, without printing matched values. Results: **no tracked sensitive paths, no tracked-but-ignored files, no credential-pattern matches in inspected history or working files**. Ignore checks for environment, SQLite and backup paths passed. This is a bounded heuristic local scan, not an assurance about remote branches, forks, deleted unreachable objects, cloud logs or every possible secret format.

`.gitignore` covers `.env` variants except examples, API data, SQLite/WAL files, contract deployments/secrets/keystore, build outputs and logs. Actual ignored credentials/databases were not copied into this report. Ignore rules do not make a leak impossible: force-adds, already tracked files, unrecognized exports, generic `.db`/SQL dumps and backups outside ignored directories can bypass them.

Before release, add dedicated secret scanning and push protection, review the full release diff, exclude credentials/data from build contexts, and scan the produced web bundle and artifact. Use Render runtime secrets for only the API/bot credentials each role needs. **The deployment private key and deployment authorization do not belong in either service, build logs or the web bundle.** Preserve local keys; rotation is only necessary if a separate investigation establishes exposure. Avoid broad filesystem/static mounts and log redaction that relies only on `.gitignore`.

## 4. RPC reliability, receipts and finality

`apps/api/src/invoices/chain.ts` verifies chain ID and runtime bytecode, reads confirmed state, checks receipt success, contract address, invoice/merchant/amount/event fields, exact receipt-log inclusion, canonical block hash and confirmation count. Hash hints are revalidated. Failure to prove an event fails closed. These protections are valuable and must not be replaced with “transaction submitted” or a cached paid flag.

The current Testnet launcher uses two confirmations. That is a configured application threshold, not a documented Mainnet finality guarantee. Notifications cannot be unsent after a deeper reorganization; define reconciliation and correction behavior. A malicious or faulty sole RPC remains a trust dependency. Startup verification through available endpoints does not prove independent agreement on every later receipt.

Recommended runtime design: bounded read retries with jitter, per-endpoint health metrics and cooldown, verified failover, operation-level deadlines and bounded receipt polling. Distinguish unavailable proof from unpaid/failed status. Never silently retry a transaction submission: the API has no business broadcasting; user-wallet approval/submission stays in the browser. Persist an event index with canonical anchors and a rewind window so restart proof recovery does not repeatedly scan the entire chain.

No live RPC stress test or fresh public transaction was performed in this audit. RPC reliability under sustained load, cloud-region latency and provider quotas remain unmeasured acceptance work.

## 5. Persistence and notification delivery

SQLite uses WAL, a 5-second busy timeout and synchronous `node:sqlite` access. It is reasonable for a low-volume single-API demo. It is not currently a horizontally replicated database: event-loop blocking, whole-table JSON reads, missing work indexes, no schema migrations and unlimited retention become operational limits.

The durable notification claim does prevent restart duplicates. It provides **at-most-once delivery attempts**, not guaranteed or exactly-once notification delivery. Claiming a batch before sending means a worker crash can strand the remaining batch. A lost API response after durable claims can have the same effect. Preserve ambiguous-send deduplication, but introduce leased pending work, outcome classification, operator reconciliation and metrics before advertising reliable alerts. Payment truth remains the verified chain even when an alert is lost.

For the first cloud demo, mount a disk only on the API and use an explicit path such as `/var/data/qie-agentpay/invoices-testnet.sqlite` after adding supported configuration. The bot should access state through the authenticated API, not a second SQLite copy. Render disks are service-local, single-instance and prevent zero-downtime deployments; they cannot be shared with another service. Their mount is runtime storage, not a build-time migration location. [Render persistent disk documentation](https://render.com/docs/disks).

Back up using a consistent SQLite backup procedure, including committed WAL state, to encrypted off-host storage; do not copy only the main database file while writes continue. Define retention, permissions, restore verification, RPO and RTO. Preserve chat routing, grants and notification states during migration. Do not overwrite existing local/Testnet databases or publish backups as build artifacts. Test disk-full, busy/locked, restart and restore behavior before launch.

Managed PostgreSQL is the preferred later option for replicas, transactionally leased outbox processing and managed backup operations. It requires an actual adapter/schema/data migration; setting DATABASE_URL does not convert the current DatabaseSync implementation. Preserve IDs, grants and deduplication with transactional migrations and rollback backups. Managed SQLite/libSQL alternatives also require compatibility work. Redis is not required merely to host the initial demo.

## 6. Recommended Render architecture

**Recommend two paid services:** one public API web service serving the existing signing bundle, plus one singleton Telegram background worker, in the same workspace/region. Keep the browser and API same-origin. The API owns the persistent SQLite disk initially; the bot owns the Telegram token and talks to the API using the shared service credential.

Render requires public web services to bind `0.0.0.0` and the assigned PORT, and supports managed public domains/HTTPS. The current loopback launchers therefore require a reviewed production profile. [Render web-service requirements](https://render.com/docs/web-services).

| Option | Assessment |
|---|---|
| API + static web together; separate polling worker | Best fit for current code. Independent restarts/resource budgets and token isolation. Two compute bills; poller still needs singleton control. |
| API + web + bot in one service | Cheapest potential demo, but not currently implemented. Requires coordinated startup, supervision, shutdown and health for both processes. Shared crash/resource/credential boundary; rolling deployment can overlap polling instances. |
| Separate static site + API + worker | Extra configuration and cross-origin security work without a clear initial benefit. Revisit for asset scale/CDN requirements. |
| Webhooks in the API service | Can eliminate the polling process for commands, but requires new authenticated ingress and durable update handling; payment notification processing still needs a reliable worker loop/outbox. |

Do not use a free sleeping API for payment monitoring. Free Render web services sleep after inactivity and cannot attach persistent disks; free Postgres is not a durable production plan. [Render free-tier limitations](https://render.com/docs/free). Background workers are a natural fit for long-running polling. [Render worker documentation](https://render.com/docs/background-workers).

Use a repo-root build context so API and web sibling paths remain valid. Each package needs its own `npm ci`; install build tools before compiling, then keep runtime dependencies minimal. Never attach contract deployment scripts to a build/start hook. The API ABI/runtime hash must be reproducible from the reviewed compiler/artifact and included in the release. There is currently no checked deployment manifest or CI enforcing this.

All packages require Node `>=24 <25`; this audit ran on Node 24.16.0 on Windows. Pin a tested, patched Node 24 version for the Linux deployment rather than relying on platform defaults; Render currently documents 24.22.1 as its default for newly created services. Linux/node:sqlite and clean-checkout acceptance remains outstanding. [Render Node version settings](https://render.com/docs/node-version).

### Estimated monthly resources and cost

These are planning estimates checked against current Render documentation/articles, not measured capacity or a purchase quote. Current small compute examples are `0.5c-512mb` at approximately $7/month and `1c-2g` at approximately $25/month. [Render compute plans](https://render.com/docs/compute-plans), [Render's published compute cost examples](https://render.com/articles/set-up-self-hosted-github-actions-runners-on-render).

| Scenario | Initial resource budget | Approximate monthly base |
|---|---|---|
| Small supervised Testnet demo | API 0.5 CPU/512 MB + worker 0.5 CPU/512 MB + 1 GB disk | $14.25 |
| More API headroom | API 1 CPU/2 GB + worker 0.5 CPU/512 MB + 1 GB disk | $32.25 |
| Single small combined service, if later implemented | Shared 0.5 CPU/512 MB + 1 GB disk | $7.25; greater coupling and untested capacity |
| Two small services + managed Postgres, after migration | Two small compute instances + smallest paid database | $20+ before database storage/usage |

Arithmetic assumes disk storage around $0.25/GB/month and a paid Postgres entry point around $6/month. Confirm the actual dashboard quote before approval. Excludes taxes, workspace upgrades, bandwidth/build overages, domain, off-host backups, RPC service and any future AI usage. The smallest database is a tiny starting tier, not a production capacity guarantee. [Render pricing](https://render.com/pricing), [Render managed Postgres pricing guide](https://render.com/articles/managed-postgresql-pricing-2026).

Load-test before choosing a tier: concurrent invoice reads/preparations, RPC request count/latency, event scan age, notification backlog, resident memory, event-loop delay, SQLite size and restart time. Start with one API and one poller; scaling SQLite API replicas or bot pollers is not currently safe.

### Public signing-link configuration plan

Choose one approved HTTPS origin, for example `https://<approved-service>.onrender.com`, and generate links as `https://<approved-service>.onrender.com/wallet/#<bytes32-invoice-id>`. The placeholder is not an existing deployment. Fragment IDs are not sent in the initial HTTP request, but are not a confidentiality mechanism: invoice identifiers and chain events remain public.

| Setting | Planned production meaning | Current limitation |
|---|---|---|
| WEB_ORIGIN | Exact public HTTPS origin; no path, credentials, query or fragment | Testnet launcher currently overwrites it with localhost |
| HOST / PORT | `0.0.0.0` / Render-assigned port | Testnet launcher currently overwrites them |
| INVOICE_DB_PATH | File under the API persistent mount | Testnet launcher currently selects a local path |
| API_BASE_URL in bot | Reachable API origin, optionally Render private hostname | Bot Testnet launcher currently pins localhost; also used for public signing links |
| Separate public signing origin | Public HTTPS origin used in Telegram links | **Proposed new configuration; not yet supported** |
| Chain / contract / start block | 1983 / verified contract above / 9943672 | Preserve existing identity verification and two-confirmation policy until reviewed |
| RPC endpoints | Official Testnet 4/5; verified health-aware policy | Selection is currently startup-only |
| BOT_API_TOKEN / Telegram token | Runtime secrets, least privilege and redacted logs | Never browser/build/public variables |

The browser should continue to use same-origin API requests. Do not publish a private internal hostname, localhost URL, deployment key or shared bearer token in Telegram links. No deployment command is supplied as ready-to-run here because the existing cloud startup/link blockers need implementation approval first.

## 7. Telegram deployment options

For the first release, retain long polling in a singleton paid worker. Do not start a cloud poller while the existing local poller remains active for the same token. Plan an approved handover; no bot settings were changed here. Current `dropPendingUpdates: true` deliberately discards pending commands on startup, so document the behavior or change it in a reviewed release. Ensure shutdown drains work and rolling deploys cannot create competing pollers. Render sends SIGTERM during deploy shutdown; the current lifecycle needs explicit tested draining. [Render deploy lifecycle](https://render.com/docs/deploys).

Webhooks are a later option: public HTTPS endpoint, validated `X-Telegram-Bot-Api-Secret-Token`, strict body schema/size limits, idempotent update IDs and durable enqueue before acknowledgement. Long polling and webhook delivery cannot be used simultaneously for the same bot. A webhook handler should not hold the HTTP request open for slow RPC scans. These are new features, not current guarantees. [Telegram Bot API webhook rules](https://core.telegram.org/bots/api#setwebhook).

Separate bot/API credentials, monitor poller conflicts, delivery failures and backlog age, and protect internal claim/ack operations. Private-network routing does not remove the need for application authentication; the public API listener still has `/internal` routes unless separately restricted.

## 8. AI vision, QIE Wallet and Mainnet

### AI-powered functionality

No LLM SDK, model request flow, prompt layer, natural-language invoice parser or model-backed endpoint was found. The bot implements deterministic commands; payment verification is deterministic. The original detailed AI product brief is not present in the inspected repository, so full compliance with that unseen vision cannot be asserted.

If the submission promises AI, either state the current scope honestly or approve a small feature such as natural-language invoice drafting/status explanation. Any model output must pass deterministic address/amount/expiry validation, produce an editable draft, and require human confirmation and wallet approval. Models must never handle keys, choose unapproved recipients, initiate payments or determine payment truth. Add prompt-injection tests, privacy controls, quotas and usage-cost limits before exposing such a feature.

### Native QIE Wallet

EIP-6963 provider selection and dedicated-provider fallback are implemented; MetaMask remains supported. Prior real-browser evidence isolated a custom-Hardhat estimation failure to the QIE Wallet estimation path despite successful calls and matching blockchain evidence. The internal wallet cause remains unconfirmed. The experimental opt-in exception is restricted to verified local chain 31337 and must remain disabled on Testnet/public networks; no global error-code-3 suppression is acceptable.

The user's completed public E2E evidence is specifically MetaMask. Before claiming native QIE Wallet production acceptance, test public-HTTPS provider discovery with both extensions, selected account/network changes, Testnet visibility, preview, approval/rejection, merchant creation, exact payment and notification signatures. Official guidance notes that the wallet's Testnet toggle must be enabled; adding the chain alone does not replace that setting. No wallet settings were changed in this audit. [Official QIE Wallet integration guide](https://docs.qie.digital/qie-wallet-integration-guide-for-websites).

### Mainnet readiness

Current application guards and deployment tooling target 31337/1983. The official guide currently lists QIE V3 Mainnet as chain 1990 and warns against legacy IDs; this is information only, not an instruction to enable it. [Official network parameters](https://docs.qie.digital/qie-wallet-integration-guide-for-websites#network-parameters).

Mainnet requires separate explicit approval, independent contract review, verified finality/RPC policy, reproducible artifacts and source verification, dedicated release/deployment authority, completed P0/P1 hardening, tested backups/recovery, monitoring/incident response, privacy/terms and wallet acceptance. Do not merely relax chain guards or reuse Testnet records. No Mainnet endpoint, deployment or transaction was used.

## 9. Dependency audit and automated verification

Fresh registry-backed `npm audit --json` results:

| Package | All-dependency findings | Interpretation |
|---|---|---|
| API | 0 | No known npm advisory reported for this installed tree |
| Bot | 0 | No known npm advisory reported for this installed tree |
| Web | 0 | No known npm advisory reported for this installed tree |
| Contracts | 5 high; 0 critical | One underlying Zod advisory propagated through Hardhat and its plugins; development tooling |

Separate fresh `npm audit --omit=dev --json` checks returned **zero findings for all four packages**. This is a dependency classification result: contract development/build tooling remains affected even though it is omitted from the production-only audit.

The five affected names are `zod`, `@nomicfoundation/hardhat-zod-utils`, `hardhat`, `@nomicfoundation/hardhat-ethers` and `@nomicfoundation/hardhat-node-test-runner`. The underlying advisory is **GHSA-mrhx-c7xc-m3w5**, oversized constrained collection validation causing memory exhaustion, CWE-770, CVSS 7.5; npm reports affected Zod versions below 4.6.6. Runtime API/bot use Zod 4.6.7. [Advisory details](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).

These are not five independent payment-contract flaws. The affected validation path is in tooling; production services should not install/run Hardhat or validate untrusted configuration through it. npm suggests incompatible major changes/downgrades for some parents and no fix for one plugin. Do not force a Zod major override without compatibility tests or run `npm audit fix --force`. Track the upstream fix and document a time-bounded dev-tooling exception with isolation if a compatible release is unavailable. Zero advisories is not proof of vulnerability-free code.

### Executed checks

| Component | Build | Typecheck | Tests |
|---|---|---|---|
| Contracts | PASS | PASS | **77 passed, 0 failed** |
| API | PASS | PASS | **59 passed, 0 failed** |
| Bot | PASS | PASS | **27 passed, 0 failed** |
| Web signing interface | PASS | PASS | **196 passed, 0 failed** |

Total: **359 passing tests**. Contract tests include the complete Phase 5 invoice-to-payment integration: merchant signing/authorization, exact-value payment, incorrect/duplicate rejection, receipt proof failure, persisted restart state and notification deduplication. That integration uses in-memory Hardhat chain 31337, temporary SQLite and mocked Telegram delivery. It does not contact the running local blockchain or public networks. The full contract suite passed with a non-failing Hardhat `network.connect()` deprecation warning.

Commands executed, from the repository root (contracts were run equivalently from their directory):

```powershell
npm.cmd --prefix apps/contracts run build
npm.cmd --prefix apps/contracts run typecheck
Push-Location apps/contracts
node node_modules/hardhat/dist/src/cli.js --network hardhatMainnet test nodejs
Pop-Location
npm.cmd --prefix apps/api run check
npm.cmd --prefix apps/bot run check
npm.cmd --prefix apps/web run check

npm.cmd --prefix apps/api audit --json
npm.cmd --prefix apps/bot audit --json
npm.cmd --prefix apps/web audit --json
npm.cmd --prefix apps/contracts audit --json

# Also executed for each of api, bot, web and contracts:
npm.cmd --prefix apps/api audit --omit=dev --json
npm.cmd --prefix apps/bot audit --omit=dev --json
npm.cmd --prefix apps/web audit --omit=dev --json
npm.cmd --prefix apps/contracts audit --omit=dev --json
```

Despite the configured name `hardhatMainnet`, that test network is explicitly `edr-simulated`, chain **31337**; it is not QIE Mainnet. Isolated test deployments/transactions occur only in memory. Build/test success is not a cloud load test, Linux acceptance test, independent security assessment or new real-wallet E2E run.

## 10. Approval-gated implementation milestones

1. **P0: release and hosting profile.** Preserve local profiles/data; add validated cloud settings, public HTTPS signing-origin separation, disk path and startup deployment checks. Produce a reviewed clean release with CI/secret scanning and reproducible Linux build. Acceptance: correct public links, listener/PORT, no secrets in artifacts, existing tests unchanged, no public transaction needed.
2. **P0: public API controls.** Route-specific abuse limits, bounded RPC/concurrency/deadlines, tracking-hint ownership/validation and retention. Acceptance: rate-limit/DoS regression tests, valid bot/payment workflows preserved, fail-closed proof checks.
3. **P0/P1: storage and recovery.** Backup/migrate/restore the current Testnet state safely; add migrations and storage health alerts. Acceptance: restore preserves grants and notification states; no overwriting local data. Agree acceptable downtime/RPO/RTO.
4. **P1: notification and RPC reliability.** Durable outbox/lease design, safe ambiguous-delivery reconciliation, indexed event cursor, per-invoice failure isolation, verified runtime read failover and singleton/draining worker lifecycle. Acceptance: crash/timeout/reorg/failover tests and no duplicate confirmed alerts.
5. **P1: hackathon acceptance.** Native QIE Wallet HTTPS/Testnet matrix, honest AI scope or separately approved bounded AI draft feature, privacy/security headers and updated user documentation. Public transactional acceptance requires separate explicit approval.
6. **P2: scaling/Mainnet preparation.** Postgres migration if load/availability demands it, optional webhook architecture, independent contract review and a separate Mainnet release decision. Do not mix this into the initial cloud profile change.

## 11. Deployment checklist — not yet executed

- [ ] Approve the intended production changes and budget; choose public Testnet scope and operational owner.
- [ ] Resolve P0 findings; review complete release contents, secret/history scans and license/dependency inventory.
- [ ] Run clean Linux Node 24 builds/checks from committed release contents; pin runtime and lockfiles.
- [ ] Configure only runtime service credentials; exclude deployment keys/tools/authorization from hosted services.
- [ ] Set approved HTTPS public origin and distinct internal API origin; verify Telegram `/wallet/#...` links externally.
- [ ] Preserve chain 1983, contract/start block, runtime hash, receipt verification and public-network compatibility guards.
- [ ] Prove both RPCs healthy from the selected cloud region; configure bounded verified failover and monitoring.
- [ ] Back up existing Testnet data consistently; restore to a separate persistent target and verify grant/deduplication integrity.
- [ ] Configure paid API disk or approved database; no replicas over service-local SQLite.
- [ ] Configure liveness/readiness, shutdown draining, resource/RPC/disk/outbox alerts and rollback runbooks.
- [ ] Arrange singleton bot handover; verify polling/webhook state without discarding commands unintentionally.
- [ ] Verify headers, request limits, token rejection, input validation and metadata/privacy behavior on HTTPS.
- [ ] Test browser connect/chain rejection/rejection recovery/preview without signing; native QIE Wallet and MetaMask both installed.
- [ ] Obtain separate approval before any cloud deployment or new public-chain transactional acceptance.
- [ ] After approval, run a small Testnet E2E and verify receipts/settlement/alert delivery; keep Mainnet disabled.

**Approval boundary:** this audit completes the requested assessment and planning artifact. Production changes, cloud deployment, credential changes, Git publication and additional blockchain transactions remain unapproved.
