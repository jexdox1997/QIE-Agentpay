# Proposed Mainnet readiness checkpoint

Prepared November 27, 2026. **Proposal only: no staging, commit, tag or push.**

- Branch: **main**.
- Local and independently read remote baseline: **94b1a5ac8eaaea86157ac586ab8dfe6c0b96e217**, tag `v0.7.0-ai-testnet-mvp`.
- Verified origin: **https://github.com/jexdox1997/QIE-Agentpay.git**.
- Proposed commit message: **feat: prepare QIE Mainnet profiles and guarded deployment**.
- Proposed annotated tag: **v0.8.0-mainnet-ready**.
- Proposed annotation: `Mainnet-capable profiles, isolated storage, guarded deployment/preflight and 560 passing regression tests; Mainnet funding, deployment and live activation remain pending.`

The proposed tag was absent in the local/remote checks. Recheck availability and branch divergence at publication; never replace a tag or force-push. No new commit hash exists yet. The index is empty and there are no unmerged entries.

## Scope and validation

Include the accepted Phase 8 API/bot/contracts/wallet source and regression tests, script entries, three Mainnet environment templates, build isolation support, ignore rules, README and Mainnet readiness/preflight documentation. Include the uncommitted Phase 7 report so operational context is reproducible. That report contains the current temporary public URL; checkpoint approval must explicitly include it. Git publication does not constitute approval to publish the URL in the hackathon submission or switch to Mainnet.

No Solidity/payment logic, Testnet deployment identity, dependency or lockfile-root declaration changed. Latest full validation passed **560 tests**: contracts 87, API 165, bot 109, web 199, with all typechecks/builds and the isolated chain-1990 invoice/payment integration passing. Phase 8.1 reran nine deployment-control tests and contract typecheck; it changed documentation/ignored operational artifacts only. The active Testnet runtime's 50 files were not rebuilt/replaced.

Mainnet is **source-ready, not deployed/live**. No funded Mainnet wallet, real Mainnet contract receipt/payment notification or actual Mainnet wallet acceptance is claimed. Do not title the milestone as a completed Mainnet deployment. Native QIE Wallet compatibility still needs real Mainnet acceptance after deployment; MetaMask remains supported.

Exclude populated environments, private keys/seeds/tokens, invoice or AI data, databases and sidecars, backup manifests/files, logs, archives, `node_modules`, `dist`, contract artifacts/cache and every `.checkpoint/` operational/recovery file. Also exclude **docs/GIT-CHECKPOINT.md**, the stale generated earlier-checkpoint review artifact; preserve it locally. Only public, verified deployment metadata is eligible; no Mainnet record exists to commit now, and no dummy record may be added.

The proposed complete snapshot is scanned without populating the index, including local secret comparison held only in memory and reachable Git history. After eventual staging, inspect the exact index and scan staged blobs again. Existing contract-development tooling's five high package findings trace to the known Zod advisory (F12); runtime audits were clean. No automatic dependency upgrade is proposed.

<!-- MANIFEST -->

## Reviewed manifest and scan summary

- **44 changed/new files**: 26 modified tracked files and 18 new files. Complete proposed snapshot: **182 files**, retaining unchanged tracked sources.
- Security scan: 183 eligible files plus 288 reachable historical blobs; **zero secret findings and zero sensitive current/history paths**. The scanned superset includes the stale excluded review document.
- No staged files, conflicts or deleted tracked paths. No populated environment or database is proposed. All four package dependency/engine declarations match their lockfile roots.
- Runtime preservation: all 50 compiled runtime files unchanged, both SQLite integrity checks passed, and four Gemini requests remain.
- Final reviewed content hashes are retained privately for future approval comparison. Recheck any changed path before staging, and rescan exact staged blobs before publication.

```text
M .gitignore
A apps/api/mainnet.env.example
M apps/api/package.json
M apps/api/src/blockchain/service.ts
M apps/api/src/config.ts
M apps/api/src/invoices/chain.ts
M apps/api/src/invoices/fee-estimate.ts
M apps/api/src/invoices/service.ts
A apps/api/src/mainnet-profile.ts
A apps/api/src/mainnet-server.ts
M apps/api/src/rpc-reliability.ts
M apps/api/src/server.ts
M apps/api/src/storage.ts
A apps/api/test/mainnet.test.ts
A apps/bot/mainnet.env.example
M apps/bot/package.json
M apps/bot/src/ai-assistant.ts
M apps/bot/src/api.ts
M apps/bot/src/bot.ts
M apps/bot/src/config.ts
M apps/bot/src/main.ts
A apps/bot/src/mainnet-main.ts
A apps/bot/test/mainnet.test.ts
M apps/contracts/hardhat.config.ts
A apps/contracts/mainnet.env.example
M apps/contracts/package.json
A apps/contracts/scripts/deploy-mainnet.ts
A apps/contracts/scripts/mainnet-deployment.ts
A apps/contracts/scripts/preflight-mainnet.ts
A apps/contracts/test/mainnet-deployment.test.ts
A apps/contracts/test/mainnet-integration.test.ts
M apps/web/build.mjs
M apps/web/src/fee-diagnostics.ts
M apps/web/src/main.ts
M apps/web/src/networks.ts
M apps/web/src/wallet-view.ts
M apps/web/src/wallet.ts
A apps/web/test/mainnet.test.ts
M apps/web/test/providers.test.ts
A docs/PHASE7-ZERO-COST-DEMO.md
A docs/PHASE8-CHECKPOINT.md
A docs/PHASE8-MAINNET-READINESS.md
A docs/PHASE81-MAINNET-PREFLIGHT.md
M README.md
```

## Future approval boundary

Obtain explicit approval for the final reviewed manifest, commit message, annotated tag and whether publication includes an atomic `main`/tag push. Stage only that manifest, scan staged contents, stop on any unexpected change/security finding/conflict, then commit/tag/push without force and verify the remote branch and peeled annotated tag. Preserve running services, populated environments, databases and recovery files. Deployment/funding/public-network activation require separate approvals even after checkpoint publication.
