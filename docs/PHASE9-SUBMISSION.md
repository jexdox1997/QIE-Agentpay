# Hackathon submission checklist — verified Mainnet MVP

Updated November 28, 2026 after [Phase 10.5 independent acceptance verification](PHASE105-MAINNET-ACCEPTANCE.md). Draft preparation only; no entry has been submitted. This replaces the earlier Testnet-only blocker assessment.

## Current decision

The deployment/Mainnet payment-demonstration gap is resolved: MetaMask merchant creation, confirmed exact-value customer payment, direct settlement, scoped alert authorization and actual Telegram receipt passed. RPC1/RPC5 independently verified the receipts, events and historical wallet balances. This is one synthetic developer acceptance payment, not a claim of organic merchant traction, revenue or production reliability.

The entry is **not ready for final submission** until video, team assets/declarations, licensing and judging access are reviewed. The approved Mainnet release milestone is v1.0.0-mainnet; successful payment or repository publication does not itself guarantee organizer eligibility.

## Official rules and deadline

Primary pages rechecked November 28: [event](https://hackathon.qie.digital/), [terms](https://hackathon.qie.digital/terms), [QIE overview](https://www.qie.digital/hackathon). FAQ answers were previously inspected from the official page's text-delivered JavaScript; current snapshot links remain in the earlier research artifacts, not this public proposal.

| Requirement | Verified rule / current status |
| --- | --- |
| Cutoff | **November 30, 2026, 23:59 CET = 23:59 WAT (Lagos) = 22:59 UTC**. Submit well before the final minute; ignore stale countdown displays. |
| Mainnet | FAQ excludes Testnet-only entries and describes Mainnet contract/transaction/frontend inspection. Mainnet deployment and MetaMask payment acceptance are now demonstrated. |
| Required materials | Mainnet deployment, open-source contracts, public live application/repository, demo video, documentation and team presentation. |
| Public form guidance | Repository URL, live demo URL, deployed contract address and track. Authenticated form may add fields; operator must check it. |
| Video | Required; no public duration, upload-host, file-size or aspect-ratio rule verified. Our 3–5-minute target is an editorial choice. |
| Team eligibility | Terms require age 18+, valid QIE wallet, no QIE/affiliate employment, legal compliance and one submission per team. Operator confirmation remains necessary. |
| Originality | Original work in the event period, IP compliance, working demo, source and documentation. FAQ permits AI-assisted development with meaningful developer understanding and maintenance. |

Official homepage FAQ and older terms disagree on judging weights/prize wording. Use current FAQ as presentation guidance and ask organizers if clarification matters; no outreach was performed. Support: **info@qie.digital**. Demo week is December 1–5; winners December 10.

## Submission links

| Item | Link/status |
| --- | --- |
| Repository | https://github.com/jexdox1997/QIE-Agentpay |
| Source implementation baseline | https://github.com/jexdox1997/QIE-Agentpay/tree/v0.8.0-mainnet-ready |
| Mainnet release milestone | https://github.com/jexdox1997/QIE-Agentpay/tree/v1.0.0-mainnet — [dated reviewed proposal](PHASE105-CHECKPOINT.md) |
| Telegram | https://t.me/QIEAgentPayBot |
| Mainnet UI | https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/ |
| Verified paid invoice | https://edinburgh-annie-vector-upcoming.trycloudflare.com/wallet/#0xe69251abf4299c4e0142e06863070e858eadb33d39734d791de7dfd42d386a84 |
| Mainnet contract | https://mainnet.qie.digital/address/0xD3bE17242Db474B165E493A33f61cD4FFB674D92 |
| Creation proof | https://mainnet.qie.digital/tx/0xbdca6da25b3c5b5a45fc3542e9e659a54f8040c9b39257f61a8bd4ed2ebbb11f |
| Payment proof | https://mainnet.qie.digital/tx/0xc90adcf896d6bef6d97df11ed62a9e4310aa3debc4d35c8347b33f7e0ee65ce8 |
| Documentation | README and docs, including verified Mainnet deployment and acceptance evidence in v1.0.0-mainnet |
| Video/team presentation | **Owner to supply approved uploaded links; none verified yet** |
| Portal | https://hackathon.qie.digital/ — operator sign-in/final approval required |

RPC verification is complete; explorer source-verification publication/rendering is not newly claimed. Contract source has MIT SPDX, but no repository-wide LICENSE was found. Owner should settle licensing/attribution before claiming all application code is openly licensed.

## Evidence and presentation boundaries

- **Current Mainnet:** exact 0.0001-QIE payment, one canonical created/paid event each, direct merchant balance increase, one recorded successful authorized Telegram send. Actual wallet interaction/message arrival are operator-confirmed; chain/database evidence was independently verified.
- **AI:** earlier real Gemini/Telegram Testnet invoice draft and cancellation passed. Current Mainnet acceptance used deterministic commands; no new Gemini call occurred. Do not edit historical AI footage into a false continuous Mainnet AI transaction.
- **Recording:** successful functionality does not prove footage exists. Use genuine recordings if available, or clearly labeled read-only retrospective receipt/UI/chat walkthroughs. Do not create a new transaction or AI request merely to film without approval.
- **Wallets:** completed Mainnet acceptance used MetaMask. Native QIE Wallet support is implemented, but its complete Mainnet E2E acceptance is not claimed.
- **Tests:** activation reran **560 tests**, builds/typechecks. Phase 10.5 did not rerun unchanged source tests; it added real Mainnet evidence and read-only verification.

## Final checklist

- [x] Verify Mainnet contract deployment, bytecode, canonical receipt and deployed address.
- [x] Fund separate merchant/customer acceptance wallets under separate approval.
- [x] Activate dedicated Mainnet storage, API, wallet interface and singleton bot.
- [x] Complete manual MetaMask creation, exact payment and real Telegram notification; independently verify settlement and deduplication evidence.
- [x] Verify public health/readiness/network/config/paid status; private paths remain blocked. Latest sampled URL is working; uptime is not guaranteed.
- [x] Approve the reviewed 12-file v1.0.0-mainnet publication; no hackathon portal submission is included in that approval.
- [ ] Recheck the public v1.0.0-mainnet repository/tag/docs links logged out before submitting the entry.
- [ ] Confirm source licensing/third-party attribution and original-work declarations.
- [ ] Confirm registration, team eligibility, member details, wallet and track. Recommended primary track: **Commerce & Real World**; AI + Autonomous Agents is a possible alternative without autonomous-signing claims.
- [ ] Record/edit/upload the [3–5-minute demo](PHASE9-DEMO-SCRIPT.md) and separate team presentation. Verify permissions and any actual form constraints.
- [ ] Recheck the temporary URL from a separate device just before submission and judging; keep host powered, awake and online. Previous Quick Tunnels disappeared while processes were alive.
- [ ] Obtain explicit final entry approval, submit before **23:59 WAT November 30**, and retain the portal acknowledgement privately.

Remaining operational limits: single-host temporary tunnel; no production uptime guarantee or independent contract audit; bounded AI/free-tier privacy/usage limits; external Telegram delivery cannot be exactly-once in all failure cases. None is concealed by the release tag. Preserve databases, private backups, all recovery files and the unchanged ledger. The remaining authorized AI budget stays **four**, irrespective of natural rolling-window increases.
