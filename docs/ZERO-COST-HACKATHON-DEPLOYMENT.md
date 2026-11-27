# Zero-cost public hackathon demo plan

Prepared November 27, 2026. **Plan only: nothing installed, exposed, restarted or deployed.** Target submission date is November 30; the exact organizer cutoff/timezone must be checked separately. No additional feature development or blockchain transaction is proposed.

## Recommendation and cost

Keep the verified Windows API, signing interface, SQLite files and singleton long-polling Telegram bot on the existing computer. Add a temporary Cloudflare Quick Tunnel for public HTTPS access to a restricted loopback reverse proxy. Do not create Render services/disks/workers: the prepared paid Render architecture is not the zero-budget route.

Cloudflare documents account/domain-free temporary URLs, no uptime guarantee, 200 in-flight requests, no SSE and a new hostname for each tunnel instance. These are demo constraints, not production hosting. Anyone with an unprotected URL can access the service. See [official Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), checked November 27, 2026.

Incremental hosting/domain/database/model expenditure: **$0**, using existing hardware/connectivity and the confirmed Gemini free-tier account. Electricity and existing Internet service still have their normal costs. No billing account, paid model fallback, paid domain, Render resource or extra AI probe is needed. Cloudflare/Caddy binaries were not found on the current command PATH during planning; installation and public exposure require approval. Use only [official Cloudflare downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) and the [official Caddy installation guide](https://caddyserver.com/docs/install).

## Topology

```text
Public browser -> HTTPS temporary Quick Tunnel -> cloudflared
               -> 127.0.0.1:8787 restricted proxy -> 127.0.0.1:3000 API + /wallet/
Telegram <-> existing singleton local bot -> private loopback API
                                      -> existing Gemini-free adapter/ledger
API -> verified QIE Testnet RPC5, backup RPC4
```

The bot's `API_BASE_URL` stays `http://127.0.0.1:3000`; only its public signing origin changes. No webhook or public bot endpoint is needed. Do not expose 8545, SQLite, a repository directory, environment files, logs, recovery files or a database administration UI.

## Configuration gate: do not tunnel the current service unchanged

The running API's `WEB_ORIGIN` is localhost and the bot's generated links are local. A browser on a public hostname would receive wrong links and fail POST origin validation. The ignored activation helper also pins localhost; it must not be blindly reused for the public origin. A future approved, controlled configuration-only restart must set the approved public origin in both services, retaining the authoritative database, initialized AI ledger, RPC identity and all existing security controls.

The public gateway must block `/internal` and `/internal/*`, strip public `Authorization` and client forwarding/IP headers, allow only wallet/API/health/readiness paths and enforce an HTTPS-origin signal from the loopback tunnel. Production API trust should be limited to the verified loopback proxy; never set `trust proxy=true`, trust all private networks or use arbitrary visitor `X-Forwarded-For`. [Cloudflare's header documentation](https://developers.cloudflare.com/fundamentals/reference/http-headers/) explains that incoming forwarding chains can contain pre-existing values. [Caddy documents upstream header controls](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

A proposed reviewable gateway configuration is below. It is **not installed or validated**; run the proxy's validator and positive/negative tests before exposing it. Loopback remains the local trust boundary. The gateway requires the connector's HTTPS indication and rewrites forwarding data instead of passing visitor-supplied chains. Do not add public port forwarding/firewall exceptions to these loopback ports.

```caddyfile
{
    admin off
}
http://:8787 {
    bind 127.0.0.1
    route {
        @internal path /internal /internal/*
        respond @internal 404
        @insecure not header X-Forwarded-Proto https
        respond @insecure "HTTPS required" 400
        @public path /wallet /wallet/* /api/* /health /ready
        reverse_proxy @public 127.0.0.1:3000 {
            header_up -Authorization
            header_up -Forwarded
            header_up -X-Forwarded-For
            header_up -X-Real-IP
            header_up -CF-Connecting-IP
            header_up -X-Forwarded-Host
            header_up X-Forwarded-Proto https
        }
        respond 404
    }
}
```

No retry/replay of POST preparations is configured. Conservatively stripping client-IP headers means public users share the gateway's rate bucket; this is restrictive rather than a rate-limit bypass. Per-visitor proxy restoration is not needed for the small demo and must not be guessed. Test actual `cloudflared` header behavior before publication; if the HTTPS indication is absent or forwarded-header spoofing bypasses controls, stop and correct the deployment configuration rather than weakening the API.

For production-mode API HTTPS enforcement, proposed launch overrides are:

| Setting | Proposed value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` / `PORT` | `127.0.0.1` / `3000` |
| API `WEB_ORIGIN` | Exact generated `https://...trycloudflare.com` origin |
| `TRUST_PROXY_CIDRS` | `127.0.0.1/32` (gateway connects over IPv4) |
| `INTERNAL_API_CIDRS` | `127.0.0.1/32` for authenticated direct-loopback bot reads |
| `INVOICE_DB_PATH` | Existing authoritative Phase 6D.3 cutover database, absolute path |
| `QIE_RPC_URL` / identity | Preserve verified RPC5 primary / RPC4 backup, chain 1983, existing contract/start block |
| Bot `API_BASE_URL` | `http://127.0.0.1:3000` |
| Bot `PUBLIC_WEB_ORIGIN` | Same exact public HTTPS origin as API |
| Bot `AI_USAGE_DB_PATH` | Existing `apps/bot/data/ai-usage.sqlite`, absolute path |

Keep local Testnet launch mode, not the Render cloud entry point (which expects mounted cloud storage). `CLOUD_MODE` remains unset for this local topology; prepared Render maintenance/polling defaults remain unchanged. Token-authenticated direct-loopback bot reads remain possible through the existing internal-peer HTTPS exception; public gateway calls cannot carry the bot token. Keep credentials in their existing private server environment files, never in public HTML/JS or command arguments. The deployment wallet key must not enter either application environment.

## Future execution sequence — requires approval

1. Approve checkpoint publication independently from public exposure. Recheck branch/tag/security state before Git operations.
2. Approve a deployment window, exact proxy configuration and controlled API/bot drain/restart. Verify readiness, four remaining AI requests, singleton polling and both database backups. Preserve all recovery files.
3. Download/verify the two official binaries without paid resources. Place the proxy configuration in an ignored operational directory. Validate it before launch:

   ```powershell
   caddy validate --config .\.checkpoint\demo-Caddyfile --adapter caddyfile
   caddy run --config .\.checkpoint\demo-Caddyfile --adapter caddyfile
   ```

4. With the gateway running and its deny/HTTPS checks already tested, start the tunnel in a separate terminal:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8787
   ```

   Record the generated HTTPS origin privately. This step publishes an endpoint and **must not run before deployment approval**. Cloudflare email-PIN protection is an optional private-review alternative, but interactive authentication must be checked with judges; do not assume anonymous health probes work through it.

5. Apply the public origin using process-specific configuration, preserving populated environment files and the exact current data paths. Gracefully drain the bot before API, take fresh consistent backups, then start the API first. Do not run a second bot or restore stale data. Validate health/readiness and existing paid invoice receipts before starting the same singleton bot.
6. Verify no actual data directory or credentials are reachable. Check public `/wallet/`, `/api/network`, `/api/invoice-config` and an existing invoice read; verify chain 1983/code/anchor and that local experimental modes are disabled. Check `/internal/*` is denied, unknown paths are denied, HTTP does not permit sensitive operations, disallowed origins fail, spoofed forwarding headers cannot bypass limits, and browser assets contain no keys/tokens. Do not stress/flood the service.
7. Check generated Telegram signing links use the public origin while bot-to-API traffic stays loopback. Existing deterministic commands and local `/ai_usage` suffice; **no live AI request or blockchain transaction is part of deployment smoke testing without separate approval**. Wallet connection/read-only preview is allowed only within the approved smoke-test scope; never auto-approve a wallet transaction.
8. Publish the working HTTPS link, Telegram bot handle, repository/tag and short demo recording only after smoke tests pass. Test from a second device. Keep the laptop awake, network stable and tunnel alive for judging; keep a recording/screenshots as backup evidence. Do not publish an environment file or diagnostic bundle.

These are proposed future commands, not an assertion that either binary/configuration has been validated here. A plain tunnel directly to port 3000 is intentionally not the recommended public boundary.

## Availability, budget and rollback

The free tunnel hostname is temporary and may change on restart; update both application origins and published submission links after any authorized tunnel replacement. The tunnel URL is not an access secret. There is no guaranteed uptime, persistence off this computer or unattended process recovery. The earlier OS reboot demonstrates this risk. A stable domain/named tunnel may be considered only if an already-owned domain and approved free configuration are available; do not buy one. This is a temporary hackathon demo, not completion of production/cloud readiness.

The Telegram bot's free-tier ledger is still global, so public users can consume the remaining four requests; never raise/reset the cap or retry quotas to impress a judge. Restrict distribution until judging, use deterministic command fallback when exhausted and use the verified recording rather than consuming requests unnecessarily. Free-tier data/privacy limits remain those in Phase 6D.1; avoid real customer/credential data.

Rollback: stop only the known tunnel/gateway processes to remove public access, then perform an approved graceful bot/API restart with the prior local-origin profile and **current** invoice/AI files. Do not delete/reset either database or restore an older backup over new records. Preserve the latest data and consistent backups. No Hardhat, Testnet contract, payment or deployment-wallet action is required.

Suggested timeline: November 27 — approve/review checkpoint; November 28 — approved tunnel/configuration smoke test and recording; November 29 — judge-device dry run and submission materials; November 30 — submit before the confirmed organizer cutoff. Do not promise a temporary tunnel will survive unattended through the deadline.
