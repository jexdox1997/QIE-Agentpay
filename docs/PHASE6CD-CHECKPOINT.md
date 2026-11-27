# Proposed Phase 6C/6D GitHub checkpoint

Prepared November 27, 2026. **Review proposal only. Nothing staged, committed, tagged or pushed.** Final actual Telegram AI acceptance passed; see [Phase 6D.6](PHASE6D6-FINAL-AI-ACCEPTANCE.md).

## Intended checkpoint

- Branch: `main`.
- Current local and independently read remote `main`: `feb726384c4d74aa9b29ad8189ae13eb1116b2b4`.
- Baseline tag: `v0.6.0-cloud-ready`; earlier MVP tag: `v0.5.0-testnet-mvp`.
- Verified origin: `https://github.com/jexdox1997/QIE-Agentpay.git` (no URL credentials).
- Proposed commit: **`feat: add resilient RPC recovery and verified Gemini payment assistant`**.
- Proposed annotated tag: **`v0.7.0-ai-testnet-mvp`**.
- Proposed annotation: `Verified QIE Testnet MVP with canonical RPC failover, recoverable Telegram notifications, secure Gemini invoice drafts and live Telegram acceptance.`

The proposed tag was absent from the read-only remote query and local tag list. Recheck at publication time; never replace an existing tag or force-push. There are no merge conflicts/unmerged entries and the index is empty. A commit hash for the new snapshot does not exist yet. Approval should specify whether it covers commit, annotated tag and atomic branch/tag push; public tunnel deployment remains a separate action.

## Included scope

Phase 6C runtime RPC failover/canonical verification, bounded retry/deadline controls, startup-budget remediation, SQLite notification outbox/leases, paginated monitoring and event cursors/reorg recovery; Phase 6D structured intent adapter and secure conversational flow; Gemini-free configuration/quotas; sanitized diagnostics and dedicated restart-safe usage accounting; all corresponding tests/templates/docs. Include README corrections for actual live acceptance and retained operational limitations. Keep reproducible manifests/lockfiles, build sources, public ABI/runtime-hash source and verified public deployment record. No Solidity/payment logic or deployed identity changes are proposed.

The full preceding verification passed **534 automated tests**, all four builds/typechecks and isolated payment integration: contracts 77, API 156, bot 105, web 196. API/bot builds were rerun at activation. Three additional invoice-acceptance provider requests passed (two synthetic handler tests and one actual Telegram request); those live checks do not inflate the automated test count. Only documentation changes were made after the successful acceptance. Actual model request diagnostics and sensitive database contents remain local, with sanitized summaries in public documentation.

## Exclusions

Exclude populated environment files, credentials, wallet keys/seed phrases, bot/provider tokens, SQLite files and companions, invoice/AI data directories, manifests containing database checksums, backups, archives, logs, `node_modules`, `dist`, contract artifacts/cache, coverage and `.checkpoint/` operational/recovery files. No excluded file is deleted or moved.

Also exclude the untracked **`docs/GIT-CHECKPOINT.md`**: it is a stale generated review artifact for the earlier MVP, not the current checkpoint proposal. Keep it locally; do not stage it via `git add .` or `git add -A`. The new current proposal and deployment plan are intentional public documentation.

`.gitignore` already excludes both application data directories and representative environment/key/log/backup paths. Public `apps/contracts/deployments/testnet.json` remains eligible and unchanged; operational local/funding deployment JSON stays ignored. No populated template or real key belongs in Git.

## Pre-commit review and limitations

Review the complete tracked/eligible-untracked source snapshot and reachable local Git history/reflogs. Scan for credential patterns, private-key markers, local secret matches held only in memory, valid English BIP-39 phrases, credential-bearing URLs and sensitive paths. Known invalid URL-rejection/redaction fixtures are narrowly reviewed, not a blanket scanner exception. Never print detected secret values. This is heuristic local evidence, not a guarantee about every encoding, remote fork or unreachable object.

Dependency audit status from Phase 6D.4: API/bot/web zero reported vulnerabilities; five existing high package findings in contract tooling trace to one Zod advisory, tracked as audit F12. No lockfile/dependency change was made. No npm automatic remediation/downgrade is proposed.

Prepared Render configuration still has maintenance enabled, cloud polling disabled and AI disabled. No cloud resource was created; the new [zero-cost plan](ZERO-COST-HACKATHON-DEPLOYMENT.md) uses existing local storage/runtime and a separately approved temporary tunnel instead of the paid Render profile.

The exact proposed changed-file manifest and final scan summary follow. They are generated for review without changing the index. Re-scan the actual staged blobs after eventual staging and before commit; this report cannot attest to a future staged snapshot.

<!-- FINAL-REVIEW -->

## Final review snapshot

- 165 candidate files and 243 historical Git blobs scanned: zero secret findings, zero sensitive current/history paths. One stale generated review artifact is excluded, leaving **164 files in the proposed complete snapshot**.
- **54 changed/new files**: 29 modified tracked and 25 eligible new files. All remaining tracked files are retained unchanged.
- No staged files, unmerged entries, deletions or lockfile/dependency-root mismatches. Four manifest/lockfile roots agree.
- Verified Render defaults: API maintenance=true; worker cloud polling=false and AI=false.
- Ignore probes cover populated environments, bot/API data, AI ledger companions, backups, logs and recovery scripts; public deployment record remains eligible. No existing data was deleted or moved.
- No staged-content scan is claimed yet: after approval, inspect and scan the exact staged blobs before committing. Recheck the remote and tag immediately before a non-force atomic push.

## Proposed changed-file manifest

```text
M .gitignore
M apps/api/.env.example
M apps/api/cloud.env.example
M apps/api/src/app.ts
M apps/api/src/blockchain/service.ts
M apps/api/src/cloud-server.ts
M apps/api/src/config.ts
M apps/api/src/invoices/chain.ts
A apps/api/src/invoices/event-scanner.ts
A apps/api/src/invoices/reliability-store.ts
M apps/api/src/invoices/routes.ts
M apps/api/src/invoices/service.ts
M apps/api/src/readiness.ts
A apps/api/src/rpc-reliability.ts
M apps/api/src/security.ts
M apps/api/src/server.ts
M apps/api/src/storage.ts
A apps/api/test/reliability.test.ts
M apps/api/test/security.test.ts
M apps/bot/.env.example
M apps/bot/cloud.env.example
A apps/bot/gemini.env.example
M apps/bot/package.json
M apps/bot/README.md
A apps/bot/src/ai-assistant.ts
A apps/bot/src/ai-diagnostics.ts
A apps/bot/src/ai-provider.ts
A apps/bot/src/ai-safety.ts
A apps/bot/src/ai-usage-init.ts
A apps/bot/src/ai-usage.ts
M apps/bot/src/api.ts
M apps/bot/src/bot.ts
M apps/bot/src/config.ts
A apps/bot/src/gemini-free.ts
M apps/bot/src/notifications.ts
M apps/bot/src/worker.ts
A apps/bot/test/ai-diagnostics.test.ts
A apps/bot/test/ai.test.ts
M apps/bot/test/bot.test.ts
A apps/bot/test/gemini.test.ts
M apps/bot/test/notifications.test.ts
M apps/contracts/test/phase5.test.ts
A docs/PHASE6C-RELIABILITY.md
A docs/PHASE6CD-CHECKPOINT.md
A docs/PHASE6D-AI.md
A docs/PHASE6D1-GEMINI.md
A docs/PHASE6D2-LIVE-ACTIVATION.md
A docs/PHASE6D3-RPC-RECOVERY.md
A docs/PHASE6D4-AI-DIAGNOSTICS.md
A docs/PHASE6D5-CONTROLLED-ACTIVATION.md
A docs/PHASE6D6-FINAL-AI-ACCEPTANCE.md
A docs/ZERO-COST-HACKATHON-DEPLOYMENT.md
M README.md
M render.yaml
```

## Future execution boundary

After explicit approval: stage only the reviewed manifest, verify no extra paths, scan staged contents, commit the exact approved message, create the annotated tag, recheck remote divergence/tag availability and use a non-force atomic push of `main` and the tag. Verify remote commit and peeled annotated tag match the new local commit. Stop on a security finding, unexpected change or conflict. Do not stop services or perform deployment as part of Git publication.
