# Disposable container fixture boundary

These files are mounted read-only at `/ci` by the manually dispatched Linux workflow. `.dockerignore` excludes this directory from the production image. Do not copy these hooks into a cloud application environment.

All credentials, users, invoice IDs, balances, events and records are synthetic. Public Mainnet deployment identifiers and public runtime bytecode are fixture anchors, not evidence of a live RPC request. There is no signing implementation. Runtime Docker networking is `none`; no ports, host network, Docker socket or real data paths are mounted. The only writable data is the UUID-named disposable volume.

The preload replaces ethers HTTP transport and Telegraf transport only in test processes; unrecognized RPC methods and external fetch calls fail. Gemini's adapter is loaded with a synthetic key but no generation is initiated. The production image has no CI mode or corresponding validation bypass.

`run.mjs` runs on the hosted runner, builds no cloud resource and writes only aggregate `.ci-results/railway-linux.json`. It removes only its own named containers and volume. `memory.peak`/`memory.events` require cgroup v2 and fail the acceptance gate if unavailable. Mock modules, telemetry and diagnostic Node processes count toward the measured container memory; no overhead is subtracted to manufacture a pass.
