# Hanabi migration and launch checks

[Room migration #46](https://github.com/atfinke/BarHanabi/issues/46) · [Reporting #51](https://github.com/atfinke/BarHanabi/issues/51) · [Three-project plan](https://github.com/atfinke/Personal-Vercel-Website/issues/12)

**Hold production.** The portfolio should link from Games to `https://hanabi.andrewfinke.com/`. The game owns the origin, assets, invites, state, reporting and release pipeline. No iframe, proxy, origin fallback, dual writes or shared player identifiers.

## Deployment contract

| Setting | Isolated preview | Final deployment |
| --- | --- | --- |
| Git ref | `migration/cloudflare-hanabi` | `main` |
| GitHub environment | `hanabi-preview` | `hanabi-production` |
| Repository variable opt-in | `HANABI_PREVIEW_ENABLED=true` | `HANABI_LIVE_ENABLED=true` |
| Worker | `bar-hanabi-preview` on workers.dev | `bar-hanabi` on the custom domain |
| D1 | `hanabi-reports-preview` | `hanabi-reports` |
| Build mode | preview | live |

Both switches default off. GitHub Actions checks code, builds with the pinned Cloudflare CLI, runs the compiled Worker under workerd, runs both browser cases and a concurrent load exercise, and validates packaging with a dry run. Pull requests receive no deployment credentials. Use a separate environment for each target, restrict the allowed branch, and require owner review for production. Each needs environment variables `HANABI_D1_ID` and `CLOUDFLARE_ACCOUNT_ID` and an environment secret `CLOUDFLARE_API_TOKEN`. Scope access to Worker release, D1 and the intended account. Grant custom-domain access only to the approved production path. No billing access is needed for deployment.

Create the named databases independently on Free. The job verifies the bound name before applying the idempotent schema and publishing the prebuilt bundle. Use synthetic games in preview. A live deploy activates the custom domain, so leave the live switch off until the coordinated approval. Preserve the Worker name and `HanabiRoom` SQLite class across releases. Never delete or rename the namespace as a rollback.

## Storage and connection contract

A random three-digit code routes directly to its Durable Object. Creation atomically reserves one unused code, probing at most twelve distinct candidates. The 1,000-code space is a ceiling, and allocation may fail earlier at high occupancy. An invite generation prevents reuse after expiry. A short code can still claim the first open partner slot, so it is a convenience for private tables, not a strong invitation secret. A room cannot replace an occupied seat silently.

Only the host-only HttpOnly credential controls the seat. Production ignores debug seat selection. Each hidden card has an opaque ID. Only authenticated participants can read an ended deal or CSV. The server rejects cross-origin mutations and socket openings. Local drag and wheel updates render immediately. The client groups changed cards at about 20 Hz, interpolates remote positions and sends a full release immediately. The server keeps gestures and draft clues on hibernating socket attachments. No idle polling or application heartbeat runs. Network loss can remain undetected until the browser reports it or the next command times out.

The deal and turn IDs reject stale commands. A receipt and changes commit atomically before acknowledgement. Reconnect starts with the authoritative view, retries the same command ID at most three sends total, and backs off after disconnect. An expired connection clears any unfinished motion. See [metrics and retention](metrics.md) for the separate private record and D1 delivery policies.

## Capacity and evidence

The local rehearsal used 12 independent Classic rooms, 36 socket opens, 776 inbound messages, 504 accepted discards, 20 repeated attempts against one room, CSV downloads and reconnects. Every game ended after the two final turns. A representative run had zero failures, p95 creation plus join of 278 ms, turn acknowledgement of 72 ms, CSV of 523 ms and reconnect of 181 ms. The median stored event payload was 447 KB and SQLite reported 188 row changes per room before final disconnect. A larger run completed 30 rooms and 1,260 turns with zero failures and a 200 ms p95 move acknowledgement. Those are local measurements. Index writes, alarms, cleanup, later reports, slower play and more layout checkpoints increase metered usage. Load tests disable the per-IP limiter in the simulator to model independent households. A separate test exercises the limiter.

Two isolated mobile Chromium contexts use 375 × 667 and 430 × 932 viewports. They test wake after quiet periods, stationary fingers, the final pose, reconnect, replay and rematch. The delayed test adds 65 ms per direction and drops the discard acknowledgement. Other fixtures exercise SQLite failure, a D1 outage and retry, a cold runtime restart, duplicate tabs, expired rooms and seat protection. These tests do not measure physical iPhone frame rates, real edge hibernation or billed usage.

Before launch, combine Hanabi use with Q-Less and portfolio use in the same UTC window. Validate [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [D1](https://developers.cloudflare.com/d1/platform/pricing/) against the actual Free plan. Count socket opens and alarms separately. Incoming application frames count 20 to one for Durable Object request billing. Idle eligible time is excluded. At 128 MiB, 13,000 GB-s/day is about 28 active room-hours across both games.

Use `node scripts/check-budget.mjs < usage.json` on actual **account totals**. The numeric JSON keys are `workerRequests`, `objectRequests` (billing units), `objectGBSeconds`, `objectReads`, `objectWrites`, `objectBytes`, `d1Reads`, `d1Writes`, `d1Bytes` and `largestD1Bytes`. The checker emits CI warnings at 70%, errors at 85%, and exits 2 for incomplete data. Connect it to the coordinator's shared monitoring feed before launch. Check build minutes, per-request CPU, retention growth, and projected peak demand separately. No paid fallback. At a quota failure, keep confirmed state, investigate the affected service, and account for the daily reset at 00:00 UTC.

## Cutover gate

**Start with fresh rooms on Cloudflare.** The owner accepts ending any unfinished Render games at the coordinated switch. There is no need to enumerate active rooms, wait for games to finish or transfer live seats and decks. Players start a new game with a fresh invite. This decision applies only to the initial move from Render.

1. **Before any Render change**, identify the finished replays and historical analytics to preserve. [Render Free](https://render.com/docs/free) has ephemeral storage and no shell. The running process has no journal export endpoint. Deploying an exporter can erase the only copy.
2. For each known finished game, use the current generation from its invite. Run `node scripts/preserve.mjs --out /private/new-folder --game 047/0123456789ab` with real owner-provided references, repeated as needed. The example is illustrative. Add `--csv` for the full pre-action export, which also increments the old export metric once. Add `--logs /private/existing-copy` for any accessible rotating journals and metrics snapshot. Keep the output encrypted at rest outside Git. Verify the checksum manifest. Missing starts or endings require review. The journal alone cannot reconstruct deck order or full live state. Keep the snapshot as a separate legacy window so it cannot double-count the journal. Local developer test logs are never production history.
3. Record the coverage and cutoff time of the historical exports. An unfinished game at the switch can leave a start without an ending. Keep it incomplete so it never counts as a win or loss. If required historical records are missing, seek a provider snapshot or get owner acceptance of the specific gap before proceeding.
4. Rehearse two physical iPhones in Safari and standalone on the isolated origin. Verify iMessage previews, native share, old fragment links, expired generations, secret-free URLs, seat recovery, hidden information, force quit, Wi-Fi loss, replay, CSV and rematch. Origin-scoped preferences, cookies and Home Screen installs cannot automatically move from onrender.com. Old provider links cannot be redirected by the new zone. Confirm the plan for reinstalling and sending fresh invitations.
5. On preview deploy two compatible Worker revisions. Accept a move on the newer revision, roll back to the older compatible Worker and verify that move, both seats, the same replay and D1 totals. Keep schema changes additive. A Worker rollback must never restore old private state over new writes.
6. **Only after owner approval**, disable Render auto-deploy before merging this branch. Capture and verify final historical exports before stopping writes on Render. Coordinate the live switch with the portfolio and Q-Less. Validate TLS, the canonical URL, both invite images, joins, two turns, replay, D1 delivery and budget. Retire Render only after the owner confirms the switch. If verification fails, stop new traffic and roll the Worker code back on the same storage. Never re-enable the old in-memory server as a second writer.
