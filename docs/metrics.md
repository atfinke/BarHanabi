# Game records and reporting

## Private room data

Each code owns a SQLite Durable Object. Its current row contains the live deal, shuffled deck, both seats, secret credentials, knowledge, scoring and the analytics cursor. Each seat gets a random ID within the room. It survives reconnection, restarts of the deal and rematches. A new room receives fresh identities. These IDs cannot count unique people.

The private history table stores accepted events with full hands and layout checkpoints keyed by deal and sequence. A turn and its ending have separate ordered records. The preceding checkpoint provides the before-image for CSV, including knowledge. The Worker only releases a seat-specific view during play. Both seats can inspect a finished deal. The room generation and deal ID scope replay requests. Invite tags confer no seat access.

Rooms retire after 24 hours without an open player connection. Archived deals remain in the room for seven days after replacement or retirement. Ended replays require the original seat cookie, which is renewed for seven days on entry. A cleared, replaced or expired credential can shorten player access. There is no public room list or reporting endpoint. Restrict room storage and backups to the operator. Tokens must never be exported, sent to D1 or included in logs. Infrastructure logs may still record request paths. Keep invitation paths out of external telemetry.

## D1

D1 receives a random deal ID, revision, last action sequence, timing, connection counts, status and aggregate counters. No private hands, player IDs, seat credentials, invite tags or room codes are sent. Only grant reporting access to operators who need it. Daily cleanup removes reports and lobby totals older than 365 days. Free storage limits may require earlier intervention.

A move and its pending summary commit in the same SQLite transaction. The five-second alarm coalesces writes and sends at most 16 summaries per batch. Monotonic revisions and event sequences protect against retries. The local copy is cleared only on matching revision after D1 succeeds. Retry delays grow from 15 seconds to one day. After six retries the row is parked. Alert on `summary_paused`. Inspect pending rows, resolve D1 availability and requeue the affected rows by setting due and attempt to zero and scheduling the room alarm. A later update to the deal also resumes delivery. No per-frame reporting or periodic idle heartbeat runs.

The home page counts successful root GET requests asynchronously by UTC day. Lobby counts and explicit replay clicks can be missed on failure. An unavailable lobby observation or a rate with an empty denominator is null. Automatic replay loading never counts as a view. A CSV request counts once per deal.

Use the D1 console or a read-only connection for these reports.

```sql
SELECT * FROM daily ORDER BY day DESC LIMIT 28;
SELECT * FROM distributions WHERE day >= date('now','-7 days') ORDER BY day, metric;
SELECT * FROM idle;
```

Daily reports group by deal creation day. Compare multi-day sums for rematches and seat fills crossing midnight. The idle gauges cover current rooms with no open connections after 30 minutes. A rematch starts a fresh deal. It inherits seat history without counting two new joins.

## Counter definitions

| Field | Meaning |
| --- | --- |
| `since`, `asOf` | Window boundaries in legacy snapshots. D1 uses created and updated in Unix milliseconds |
| `lobbyRequests`, `rooms`, `filled` | GETs of the root page, created rooms and rooms that have seen both seats. GETs include refreshes and crawlers. |
| `joins`, `reconnects` | First connection per seat per room and returns after the last tab closed. Parallel tabs do not add joins. |
| `started`, `completed`, `outcomes` | Deals with a first accepted move, games ending by deck, strikes or perfect score, and counts by reason including forfeits |
| `settings`, `scores`, `seatsAtEnd` | Distributions of validated starting settings per deal, completed scores by variant and distinct seats seen per finished room |
| `actions`, `rejectedMoves` | Accepted rank clues, color clues, successful plays, misplays and discards. Rejections count invalid turn attempts on the live deal and turn. Stale messages and duplicate receipts are excluded. |
| `turns`, `duration` | Wall time between consecutive accepted moves and from first move to end, including interruptions. Divide totalMs by samples when samples is positive. |
| `abandonedByRestart`, `inactive`, `unfilled` | Started deals replaced before an ending, started deals idle without connections for 30 minutes, and unstarted rooms idle that long with fewer than two seats seen. The latter two are reversible gauges. |
| `replayed`, `exports`, `rematches`, `restarts` | Deals with an explicit Replay click or CSV request, new deals after an ending, and resets before an ending |

Room fill is `filled / rooms`. Use `rooms + rematches + restarts` as the deal denominator for start rate. For replay and rematch rates divide by the sum of outcomes, including forfeits. Count the first qualifying replay and export per deal. The automatic replay fetch for the score screen is excluded. A replay click is a best-effort signal to the same server and may be lost. Accepted turns and outcomes come from ordered server events. For a misplay rate divide misplays by successful plays plus misplays. Treat empty denominators as missing.

Rematches measure continued play within one room. Measuring unique visitors, cross-day player retention or acquisition attribution would require additional tracking. The current schema deliberately avoids that tracking.
