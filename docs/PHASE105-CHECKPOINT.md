# Proposed v1.0.0-mainnet checkpoint

November 28, 2026. **Proposal only: no staging, commit, tag or push.**

- Repository: https://github.com/jexdox1997/QIE-Agentpay
- Branch: **main**.
- Local and read-only verified remote baseline: **`4b6cd332e3d9127d3ba63577d6aa34a0024ebddd`**, `v0.8.0-mainnet-ready`.
- Proposed commit: **`docs: record verified QIE Mainnet acceptance and submission readiness`**.
- Proposed annotated tag: **`v1.0.0-mainnet`** — absent locally and remotely at verification.
- Proposed annotation: **Verified QIE Mainnet MVP: MetaMask invoice creation, exact-value merchant settlement and one authorized Telegram notification; 560-test baseline and temporary-hosting limits documented.**

This is a Mainnet MVP milestone, not a claim of an independent security audit, production availability or native QIE Wallet acceptance. Application source already shipped in v0.8.0; this proposed delta consists of verified public deployment metadata and documentation/evidence updates. No contract logic, deployed address, library version, populated configuration or database belongs in the commit.

Scope: README, public strict-schema Mainnet deployment manifest, Phase 9/9.1 and Phase 10.1–10.5 reports, updated submission/video materials and this proposal. Preserve historical reports as dated evidence; current status is [Phase 10.5](PHASE105-MAINNET-ACCEPTANCE.md).

Exclude populated environments/credentials, signer keys, database contents/sidecars, AI ledger, Telegram chat IDs/subscription grants/signatures, backups, logs, dependencies/build outputs, and **all `.checkpoint/` operational/recovery/runtime files**. Also exclude stale generated `docs/GIT-CHECKPOINT.md` while preserving it locally. The runtime release currently lives under ignored `.checkpoint/`; exclusion from Git is not permission to delete it or stop services.

Validation baseline: **560 passed** in Phase 10.4 (contracts 87, API 165, bot 109, web 199), with all builds/typechecks, 20 isolated Mainnet assertions, 17 isolated gateway checks, 47 public security assertions and six additional sensitive-path checks. Phase 10.5 independently verified actual Mainnet receipts/events/settlement and one recorded Telegram send; it did not repeat the unchanged full suite.

## Reviewed proposed manifest

**12 files**: 1 modified tracked file and 11 new files. Complete candidate snapshot: **193 files**. No application-source, dependency, lockfile or Solidity changes since v0.8.0 are included.

```text
A apps/contracts/deployments/mainnet.json
A docs/PHASE101-MAINNET-PREFLIGHT.md
A docs/PHASE102-MAINNET-DEPLOYMENT.md
A docs/PHASE103-MAINNET-FUNDING.md
A docs/PHASE104-MAINNET-ACTIVATION.md
A docs/PHASE105-CHECKPOINT.md
A docs/PHASE105-MAINNET-ACCEPTANCE.md
A docs/PHASE9-DEMO-SCRIPT.md
A docs/PHASE9-SUBMISSION-COPY.md
A docs/PHASE9-SUBMISSION.md
A docs/PHASE91-PUBLIC-DEMO-RECOVERY.md
M README.md
```

Pre-staging security review scanned 194 eligible files (including the stale excluded review artifact) and 288 historical blobs with **zero secret findings and zero sensitive current/history paths**. A separate in-memory configured Mainnet signer-key comparison found zero matches outside ignored local storage. No populated environment, database, ledger, backup or log is eligible. The exact staged blobs must be rescanned after future approval.

Public transaction hashes, wallet addresses, the paid invoice ID and temporary demo URL are intentionally included as verified evidence. Approval to publish this checkpoint would include those public links; it would not authorize a hackathon portal submission. Hashes of the reviewed working files are retained privately for future approval comparison.


Final publication, if approved, must recheck hashes, branch/remote/tag availability, scan the exact index after staging only this manifest, commit/tag with the approved wording, push main and the tag atomically without force, and independently verify remote branch, tag object and peeled commit. Stop on conflicts, new secret findings or unexpected changes. No Git publication or hackathon submission is authorized yet.
