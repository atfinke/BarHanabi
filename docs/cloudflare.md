# Cloudflare releases

[Bar Hanabi](https://hanabi.andrewfinke.com/) runs independently on the `bar-hanabi` Worker. Each room has a SQLite-backed `HanabiRoom` Durable Object. The `REPORTS` binding points to the `hanabi-reports` D1 database. The daily retention job runs at 04:17 UTC.

## Publishing from main

The [Hanabi workflow](../.github/workflows/hanabi.yml) checks pull requests, pushes to `main` and manual runs. Verification uses local databases and a local Workers runtime. There is one production Worker and no remote staging environment. Local tests use the same Worker with an inert D1 ID and local storage. Leave HANABI_D1_ID unset outside the release job. Only the publish job needs deployment credentials.

1. Restrict the GitHub environment `hanabi-production` to `main`. Set its variables `CLOUDFLARE_ACCOUNT_ID` and `HANABI_D1_ID` to the account ID and production D1 UUID. Store `CLOUDFLARE_API_TOKEN` as an environment secret with Workers Scripts and D1 edit access to the production account. Manage the existing custom domain in Cloudflare. Deployments need no DNS privileges.
2. Set the repository variable `HANABI_LIVE_ENABLED=true` to publish after successful checks on `main`. An unset or false value leaves checks running and skips deployment.
3. The publish job builds the Worker, verifies the database name, applies the idempotent reporting schema and deploys the validated bundle. Keep schema changes additive. Preserve the Worker name, room class and database across releases.

After publishing, check HTTPS, invites, two-player moves, reconnect, replay and D1 reporting. Include [physical device checks](hosting-and-discovery.md#home-screen-checks) for mobile changes. To recover from a bad deployment, pause publishing and roll back to a compatible Worker version on the same storage. Never restore an old snapshot over accepted moves.

## Storage and connection contract

A random three-digit code routes directly to its Durable Object. Creation atomically reserves one unused code, probing at most twelve distinct candidates. The 1,000-code space is a ceiling, and allocation may fail earlier at high occupancy. An invite generation prevents reuse after expiry. A short code can still claim the first open partner slot, so it is a convenience for private tables, not a strong invitation secret. A room cannot replace an occupied seat silently.

Only the host-only HttpOnly credential controls the seat. URL parameters cannot switch seats. Each hidden card has an opaque ID. Only authenticated participants can read an ended deal or CSV. The server rejects cross-origin mutations and socket openings. Local drag and wheel updates render immediately. The client groups changed cards at about 20 Hz, interpolates remote positions and sends a full release immediately. The server keeps gestures and draft clues on hibernating socket attachments. No idle polling or application heartbeat runs. Network loss can remain undetected until the browser reports it or the next command times out.

The deal and turn IDs reject stale commands. A receipt and changes commit atomically before acknowledgement. Reconnect starts with the authoritative view, retries the same command ID at most three sends total, and backs off after disconnect. An expired connection clears any unfinished motion. See [metrics and retention](metrics.md) for the separate private record and D1 delivery policies.

## Capacity and evidence

The local rehearsal used 12 independent Classic rooms, 36 socket opens, 776 inbound messages, 504 accepted discards, 20 repeated attempts against one room, CSV downloads and reconnects. Every game ended after the two final turns. A representative run had zero failures, p95 creation plus join of 278 ms, turn acknowledgement of 72 ms, CSV of 523 ms and reconnect of 181 ms. The median stored event payload was 447 KB and SQLite reported 188 row changes per room before final disconnect. A larger run completed 30 rooms and 1,260 turns with zero failures and a 200 ms p95 move acknowledgement. Those are local measurements. Index writes, alarms, cleanup, later reports, slower play and more layout checkpoints increase metered usage. Load tests disable the per-IP limiter in the simulator to model independent households. A separate test exercises the limiter.

Two isolated mobile Chromium contexts use 375 × 667 and 430 × 932 viewports. They test wake after quiet periods, stationary fingers, the final pose, reconnect, replay and rematch. The delayed test adds 65 ms per direction and drops the discard acknowledgement. Other fixtures exercise SQLite failure, a D1 outage and retry, a cold runtime restart, duplicate tabs, expired rooms and seat protection. These tests do not measure physical iPhone frame rates, real edge hibernation or billed usage.

Include No Q, the portfolio and all other account workloads in the same UTC window. Validate [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [D1](https://developers.cloudflare.com/d1/platform/pricing/) against the actual Free plan. Count socket opens and alarms separately. Incoming application frames count 20 to one for Durable Object request billing. Idle eligible time is excluded. At 128 MiB, 13,000 GB-s/day is about 28 active room-hours across both games.

Use `node scripts/check-budget.mjs < usage.json` on actual **account totals**. The numeric JSON keys are `workerRequests`, `objectRequests` (billing units), `objectGBSeconds`, `objectReads`, `objectWrites`, `objectBytes`, `d1Reads`, `d1Writes`, `d1Bytes` and `largestD1Bytes`. The checker emits CI warnings at 80%, errors at 100%, and exits 2 for incomplete data. It needs measured account totals as input and does not send alerts itself. Check build minutes, per-request CPU, retention growth, and projected peak demand separately. No paid fallback. At a quota failure, keep confirmed state, investigate the affected service, and account for the daily reset at 00:00 UTC.
