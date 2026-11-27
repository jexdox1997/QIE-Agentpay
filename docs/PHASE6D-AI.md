# Phase 6D — AI-powered Telegram payment assistant

Implemented locally on 27 November 2026. Baseline: Phase 6C, 461 passing tests. This phase adds an optional Telegram intent classifier and conversational invoice drafting, not an autonomous payment agent. AI, cloud polling and deployment remain disabled in the prepared configuration. No paid model request or real Telegram acceptance was performed.

For the subsequently prepared $0 Google profile, current model-access restrictions, quota gates and coordinated local upgrade procedure, see [Phase 6D.1 Gemini preparation](PHASE6D1-GEMINI.md). Its provider-specific settings supersede the generic defaults below only when `AI_PROVIDER=gemini-free` is explicitly selected.

## Architecture and scope

The original detailed AI project brief is not present in the repository; the Phase 6 audit identifies that gap. This implementation follows the approved Phase 6D requirements and preserves the successfully tested noncustodial payment flow.

`Telegram text → input gate → bounded session/usage admission → model JSON → strict Zod schema → deterministic intent switch → existing ApiClient → verified backend`

For invoice creation there is an additional mandatory boundary:

`validated draft → full summary → one-time /confirm code → fresh network check → existing unsigned preparation endpoint → secure signing link → explicit browser wallet approval`

The model receives no tools, API credentials, Telegram user/chat identifiers, authorization grants, receipts, balances, RPC credentials or signing material. It returns only an intent and nullable extraction fields. No model-generated prose is displayed. The bot never evaluates code, follows model URLs, invokes arbitrary paths or forwards model request objects to the API. Model misclassification can select only a fixed supported operation and cannot prepare an invoice without the user's independent confirmation code.

### Supported intents

| Intent | Deterministic behavior |
|---|---|
| CREATE_INVOICE | Collect merchant, amount, description, expiry; validate; show summary; require explicit confirmation before preparation |
| CHECK_INVOICE_STATUS | Read the user-supplied invoice ID through the existing verified API |
| GET_PAYMENT_LINK | Supply the configured signing link only for a verified unpaid invoice; refuse prepared, expired or paid invoices |
| CHECK_WALLET_BALANCE | Query the public address actually supplied by the user; preserve exact API decimal precision |
| GET_NETWORK_INFORMATION | Display only API network name, chain ID and currency |
| PAYMENT_ASSISTANCE | Fixed noncustodial workflow explanation; no model-supplied blockchain facts |
| HELP | Fixed guidance and deterministic-command fallback |
| UNKNOWN | Safe fallback; no backend operation |

Existing `/start`, `/help`, `/network`, `/balance`, `/invoice`, `/invoice_status` and `/payment` commands bypass AI. `/cancel` and `/reset` clear AI context, and `/confirm <code>` confirms only a current AI summary. Commands continue working with AI disabled or unavailable. Natural-language assistance is private-chat only; deterministic read commands retain their existing behavior.

## Provider adapter and configuration

The worker uses native fetch against an operator-configured HTTPS Chat Completions endpoint. It requests `response_format: json_schema` with strict schema validation, `store: false` and `max_completion_tokens`. The adapter independently validates the response envelope, stop reason, absence of tool calls/refusal, JSON object and strict Zod schema. It fails closed on unsupported providers/models; it does not downgrade to unstructured prose or JSON-only output. See the [official Chat Completions reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) and [structured-output guide](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat).

No SDK/dependency or lockfile change was required. This adapter intentionally targets the compatible Chat Completions subset; other OpenAI-compatible providers must support these fields, JSON Schema constraints, nullable properties and stop semantics. No live compatibility with any particular model is asserted.

| Worker variable | Default / validation |
|---|---|
| AI_ENABLED | `false`; only `true`/`false` accepted |
| AI_PROVIDER_URL | `https://api.openai.com/v1/chat/completions`; HTTPS DNS URL ending `/chat/completions`, without userinfo/query/fragment, IP literals or local/internal suffixes |
| AI_MODEL | Required when enabled; operator chooses a currently supported structured-output model; no automatic model selection |
| AI_API_KEY | Required when enabled; runtime secret only, never API/web/frontend configuration |
| AI_TIMEOUT_MS | 8000; allowed 100–10000; one total deadline includes retry wait, fetch and response reading |
| AI_MAX_OUTPUT_TOKENS | 512; allowed 128–1024; provider-enforced completion token cap |
| AI_MAX_RETRIES | 0; allowed 0–1; retry only explicit HTTP 429/503 rejection, with bounded 200 ms wait within the same deadline |
| AI_USER_PER_MINUTE | 4; allowed 1–10; per Telegram user across chats |
| AI_USER_PER_DAY | 20; allowed 1–100; UTC-day counter, includes failed classifications |
| AI_GLOBAL_PER_DAY | 200; allowed 1–1000; total classification admissions per UTC day |

Hard limits: two assistant operations, two physical model operations, 1200 input characters, 600 serialized draft characters, 8192 UTF-8 bytes for the complete outbound request, 32768 response bytes and one result choice. Input is byte/character bounded rather than tokenized locally; output has a model token cap. Provider retries can double wire attempts if explicitly enabled; default zero avoids that multiplication. Network failures, timeouts, malformed output and HTTP 500 are never retried. A transport ignoring abort holds its physical provider slot until settlement, preventing abandoned-request amplification. Late responses cannot initiate retries or backend actions.

Session and usage maps are each capped at 1000 identities. Counters are in-memory and reset on worker restart; `/reset` and `/cancel` do not reset them. Provider-side project spend controls and monitoring are required before paid activation; these application limits are not a durable monetary cap or multi-worker quota service. The existing cloud singleton lease remains mandatory and unchanged.

### Future setup, requiring separate activation approval

1. Choose a trusted HTTPS provider and compatible model. Review its retention policy and configure a dedicated low-budget/restricted API project. The endpoint is operator-controlled, never user/model-controlled; HTTPS/domain validation is not an egress firewall against a malicious operator or DNS rebinding.
2. Set the model and API key in the worker runtime secret configuration. Never add the AI key to the Express API, browser build, shared public config or committed template. Leave deployment wallet credentials out of all cloud runtimes.
3. Set bounded quotas and provider-side spend controls, then explicitly approve `AI_ENABLED=true` and a coordinated worker restart. No populated environment was edited or service restarted here.
4. Review privacy notice and manual acceptance before opening AI to users. Do not enable cloud polling as part of AI configuration: Phase 6B's separately approved singleton handover still applies.

Templates: `apps/bot/.env.example`, `apps/bot/cloud.env.example`; `render.yaml` explicitly keeps `AI_ENABLED=false`, `CLOUD_POLLING_ENABLED=false` and API maintenance enabled. Existing local/Testnet profiles inherit optional AI configuration but otherwise retain their pinned API/chain behavior.

## Conversation and confirmation safety

Only bounded draft fields are retained, not a transcript. Sessions are keyed by Telegram user **and** chat and expire 15 minutes after creation, without sliding renewal. An unreferenced timer clears expired drafts even without new traffic; access also checks absolute time. Cancel/reset clears the session, invalidates in-flight draft results and destroys unconsumed confirmation codes. Separate per-user quota metadata lasts at most the current UTC day and is purged on later admissions/process restart; it contains no raw text.

Merchant validation uses the existing checksum-aware address schema and rejects zero. New merchant/balance addresses must appear in the user's text; the model cannot silently substitute an address. Exact decimal QIE values are checked with `parseEther`, positive uint256 bounds and at most 18 fractional digits. Scientific notation, zero, negative values and excessive precision fail. Descriptions are trimmed, limited to 240 characters, and reject controls/bidirectional formatting and sensitive-looking content.

Expiration supports positive whole minutes/hours/days, or an explicit UTC date `YYYY-MM-DDTHH:mm:ssZ`, no more than one year ahead. Ambiguous local dates/time zones and invalid calendar dates are rejected. The summary displays the exact absolute UTC expiry; confirmation passes that same timestamp into the existing preparation client rather than extending it when the user waits. It also displays the API-verified network, merchant, amount and description.

Only a literal `/confirm <random 16-hex-character code>` bound to that session can prepare. “Yes,” model output and old codes cannot confirm. A natural-language edit invalidates the previous code. Confirmation rechecks expiry and API chain, consumes its code before asynchronous preparation, and compares the preparation result's merchant, amountWei, description, expiry, chain and prepared state against the reviewed fields before showing a link. The existing API is still responsible for contract/deployment validation and unsigned calldata. Preparation remains explicitly **not created on chain** and is not proof of merchant ownership.

Concurrent updates are single-flight per session; non-increasing Telegram message IDs are ignored. Duplicate confirmation and API timeout do not trigger automatic retries. A lost preparation response can leave an unsigned prepared record; the reply warns that its outcome is uncertain. Restart invalidates all old codes. This is not persistent cross-process exactly-once preparation: a user can intentionally start a new draft, and old message replay after restart can create a new draft but cannot reuse an old confirmation. Cancellation cannot undo an API request already submitted or a wallet transaction.

## Secrets, prompt injection and blockchain truth

The input gate runs before deterministic commands and AI. It rejects credential labels, common token prefixes, secret-shaped hex and runs of English BIP-39 words without logging/echoing them. Sensitive input clears an existing AI session. The assistant and adapter recheck extracted fields. Every bytes32 value is removed before model transmission. Exactly one user-supplied public invoice ID is bound locally for invoice/status/payment requests and is never retained in draft context or sent to the model.

A private key and invoice ID can have identical bytes32 representations; software cannot infer their meaning from bytes alone. Invoice-context values may be queried as public IDs, but are never passed to the model or echoed on an unsuccessful lookup. Rejecting arbitrary unlabeled/disguised secrets perfectly is impossible; the gate is conservative and may reject legitimate text. English mnemonic detection does not cover every language or encoding. Do not paste secrets anywhere, including Telegram: the bot cannot delete platform history or undo a user's disclosure. The provider sees only screened public text and draft fields, but users can include personal data in free text; avoid it and review provider retention. `store:false` is not a universal zero-retention guarantee.

Model output is untrusted input, even with structured output. Unknown keys/intents, numbers instead of decimal strings, tools, refusal, truncation and malformed data fail closed. Prompt instructions are defense in depth; the actual security boundaries are the strict schema, fixed operation switch, input validation and independent user confirmation. There is no model-controlled fee selection, signing, broadcasting, RPC path, recipient authorization or receipt confirmation. Telegram replies use plain text, without model-supplied Markdown/HTML parse modes or arbitrary model links. Safe signing links come only from `ApiClient.signingLink` and the validated public origin.

Balances, network facts, invoice status, transaction hashes and confirmations come only from the existing validated ApiClient and Phase 6A/6C backend proof pipeline. Prepared/unpaid/expired/paid remain distinct. Paid invoices require API payment proof; missing evidence is rejected. Merchant notification signature authorization, exact-value payment, browser wallet approval, Testnet identity and local compatibility restrictions are untouched.

## Estimated usage cost

No paid requests were made and no model price is assumed by code. Consult the [current official pricing](https://developers.openai.com/api/docs/pricing) and selected provider/model terms before activation; availability and rates vary.

Planning formula: `(input tokens × input USD/million + output tokens × output USD/million) / 1,000,000` per wire request. For **illustrative assumed rates**, not a provider quote, of $1/million input and $4/million output, a 1000-input/256-output classification costs about $0.002024. At the default 200 admissions/day and zero retries this is about $0.405/day or $12.15 per 30 days. One user at 20/day is about $0.0405/day. Long/Unicode inputs, larger completions, provider-side token accounting and retries increase this; one enabled retry can double these request counts. These are examples, not maximum charges. Configure external budget enforcement, alerts and a kill switch (`AI_ENABLED=false`) before paid use.

## Automated verification and manual acceptance

All AI tests use injected mock fetch/providers; all Telegram tests use fixtures. No real AI endpoint/key or Telegram request is needed. Existing API, web and contract suites run unchanged apart from the already-approved Phase 6C work. Contract integration runs against an isolated in-memory Hardhat EDR chain 31337, never the running local node or a public RPC.

Coverage includes all intents, strict output shape, missing fields, exact decimal validation, confirmation/edits/cancel/reset/expiry, session isolation, duplicate/reordered updates, concurrent confirmation, fabricated addresses, prompt injection/tool rejection, sensitive input/model fields, ID redaction, disabled/group fallback, exact API facts, prepared/paid evidence distinction, network changes, uncertain preparation, quotas/capacity, provider rejection/retry/outage/deadline/body limit/late-response behavior, and deterministic Telegram command compatibility.

| Component | Typecheck | Build | Tests |
|---|---|---|---|
| API | PASS | PASS | 150 passed, 0 failed |
| Bot | PASS | PASS | 69 passed, 0 failed |
| Web | PASS | PASS | 196 passed, 0 failed |
| Contracts, including isolated invoice/payment integration | PASS | PASS | 77 passed, 0 failed |

**492 tests passed, 0 failed** (31 additional tests over Phase 6C). The final source/history security scan covered 150 eligible files with zero secret findings and zero sensitive paths. Git whitespace checks passed, no files are staged, and Solidity/deployment records have no diff. Cloud maintenance is still true; cloud polling and AI remain false. Check output is confined to ignored logs; no generated build outputs or temporary checkpoint helpers are release source.

```powershell
npm.cmd --prefix apps/bot run check
npm.cmd --prefix apps/api run check
npm.cmd --prefix apps/web run check
npm.cmd --prefix apps/contracts run build
npm.cmd --prefix apps/contracts run typecheck
Push-Location apps/contracts
node node_modules/hardhat/dist/src/cli.js --network hardhatMainnet test nodejs
Pop-Location
```

`hardhatMainnet` in this repository is the explicitly configured in-memory chain 31337, not public Mainnet. Its suite includes the full isolated payment integration. The existing Hardhat network.connect deprecation warning is non-failing.

After separate approval for paid/provider activation and worker restart, manually verify in a private chat:

1. Use deterministic `/network`, `/balance` and `/help` with AI disabled. Confirm normal behavior and disabled-mode fallback for natural text.
2. Enable the approved provider profile and ask “Which network is this?” and “Balance of <public address>”. Compare with deterministic API-backed commands.
3. Say “Prepare an invoice for 0.001 QIE,” then supply a public merchant, description and “60 minutes” when asked. Verify the complete summary, chain and UTC expiry. No invoice preparation should occur before the exact `/confirm` command.
4. Cancel, edit and test an old code; none should prepare. Start again, confirm once, repeat the code and verify only one preparation. Open the configured signing link read-only and verify the invoice remains prepared until an independently authorized merchant wallet transaction.
5. Ask for status/payment instructions for existing public invoice IDs. Compare prepared, unpaid, expired and verified paid cases against deterministic commands. Do not pay or sign as part of this phase.
6. Simulate provider unavailability in an isolated environment, verify safe fallback, check quota limits and verify a second user/chat cannot confirm the first session's code. Never send real secrets to test the input gate.

Live-model extraction quality, multilingual behavior, actual cloud egress/provider latency and Telegram manual acceptance remain unverified. This is focused payment assistance, not general financial advice or arbitrary account management.

## Files and operational impact

New: `apps/bot/src/ai-safety.ts`, `ai-provider.ts`, `ai-assistant.ts`, `apps/bot/test/ai.test.ts`, this report.

Updated: `apps/bot/src/config.ts`, `worker.ts`, `bot.ts`, `api.ts` (optional precisely validated absolute expiry; existing callers retain relative minutes); `apps/bot/test/bot.test.ts` (secret-rejection expectation); both bot environment templates; bot/root README; prepared Render worker AI-disabled flag.

No SQLite schema, existing database, populated environment, Solidity, deployed identity, web signing code or API security source was changed by Phase 6D. Existing uncommitted Phase 6C changes remain preserved. No service stop/restart, paid request, public transaction, Render resource, commit or push occurred. This phase is an implementation/automated-test milestone, not operational activation. Stop and wait for further approval.
