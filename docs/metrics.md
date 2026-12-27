# Game records and reporting

## Private room data

Each code owns a SQLite Durable Object. Its current row contains the live deal, shuffled deck, both seats, secret credentials, knowledge, scoring and the analytics cursor. Each seat gets a random ID within the room. It survives reconnection, restarts of the deal and rematches. A new room receives fresh identities. These IDs cannot count unique people.

The private history table stores accepted events with full hands and layout checkpoints keyed by deal and sequence. A turn and its ending have separate ordered records. The preceding checkpoint provides the before-image for CSV, including knowledge. The Worker only releases a seat-specific view during play. Both seats can inspect a finished deal. The room generation and deal ID scope replay requests. Invite tags confer no seat access.

Rooms retire after 24 hours without an open player connection. Archived deals remain in the room for seven days after replacement or retirement. Ended replays require the original seat cookie, which is renewed for seven days on entry. A cleared, replaced or expired credential can shorten player access. There is no public room list or reporting endpoint. Restrict room storage and backups to the operator. Tokens must never be exported, sent to D1 or included in logs. Infrastructure logs may still record request paths. Keep invitation paths out of external telemetry.

## D1

D1 receives a random deal ID, revision, last action sequence, timing, connection counts, status, aggregate counters and a compact turn history. Private hands, room player IDs, seat credentials, invite tags and room codes stay out of these records. Only the owner should have access to reports. Deal summaries, arrivals and lobby totals have no scheduled expiration. At 400 MB of the 500 MB D1 Free limit, daily cleanup can remove turn traces from up to 500 of the oldest deals over 35 days old. The counts and browser profiles survive compaction. Monitor storage and archive before reaching capacity.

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
| `created`, `updated` | D1 deal creation and latest summary update in Unix milliseconds |
| `lobbyRequests`, `rooms`, `filled` | GETs of the root page, created rooms and rooms that have seen both seats. GETs include refreshes and crawlers. |
| `joins`, `reconnects` | First connection per seat per room and returns after the last tab closed. Parallel tabs do not add joins. |
| `started`, `completed`, `outcomes` | Deals with a first accepted move, games ending by deck, strikes or perfect score, and counts by reason including forfeits |
| `settings`, `scores`, `seatsAtEnd` | Distributions of validated starting settings per deal, completed scores by variant and distinct seats seen per finished room |
| `actions`, `rejectedMoves` | Accepted rank clues, color clues, successful plays, misplays and discards. Rejections count invalid turn attempts on the live deal and turn. Stale messages and duplicate receipts are excluded. |
| `turns`, `duration` | Wall time between consecutive accepted moves and from first move to end, including interruptions. Divide totalMs by samples when samples is positive. |
| `abandonedByRestart`, `inactive`, `unfilled` | Started deals replaced before an ending, started deals idle without connections for 30 minutes, and unstarted rooms idle that long with fewer than two seats seen. The latter two are reversible gauges. |
| `replayed`, `exports`, `rematches`, `restarts` | Deals with an explicit Replay click or CSV request, new deals after an ending, and resets before an ending |

Room fill is `filled / rooms`. Use `rooms + rematches + restarts` as the deal denominator for start rate. For replay and rematch rates divide by the sum of outcomes, including forfeits. Count the first qualifying replay and export per deal. The automatic replay fetch for the score screen is excluded. A replay click is a best-effort signal to the same server and may be lost. Accepted turns and outcomes come from ordered server events. For a misplay rate divide misplays by successful plays plus misplays. Treat empty denominators as missing.

## Private 28-day report

`scripts/stats.mjs` exports `report(query)` for the owner's local report. Supply an authenticated, read-only `query(sql)` function returning an array of D1 rows. D1 groups observations before returning them. No report endpoint or account token is shipped to browsers.

The report covers deals created today and the preceding 27 UTC days. Top-level action counts include unfinished deals. Variant heat maps and clue comparisons include completed deals with detailed observations. Pre-release deals retain their original counters. There is no backfill. Turn time excludes the first move. Duration runs from first action to ending, including forfeits. Room wait is creation to the second seat's first connection. Inactive and unfilled counts can change when players return. Abandonments count started deals retired without an ending.

The game records a portfolio referral category only on a tagged arrival. It removes the tags before sharing. Each seat's first accepted move consumes that referral. A rematch, invite recipient or reconnect cannot duplicate the credit. The categories are self-reported. They support comparisons of aggregate starts per source.

New random game-specific IDs persist until the browser clears local storage. Previously saved opt-outs and ID expiration dates are honored. An expired ID is replaced on the next visit that needs one. Access to existing rooms still depends on the separate seat cookie. The report counts distinct IDs that took a turn and the subset with first turns on two or more UTC days across deals. These are browser profiles. Shared devices, clearing storage, opting out and rotation affect coverage.

### Private dashboard

New deals keep a small `counts.strategy` summary in the existing D1 write. The dashboard uses completed games, excluding forfeits. Each play adds one attempt to three independent groups in `strategy.plays`. Each group stores `[attempts, bombs]`. The groups describe the played face (for example `red5`), the positive clues on that card (`none`, `rank`, `color`, `both`) and what the player could deduce immediately before playing.

* `safe` means every possible identity fit the stacks. A rank-one clue on the first turn can be enough.
* `risk` means only some identities fit.
* `blocked` means none fit.

The possibilities account for clues, the visible partner hand, discards and fireworks. They cannot reveal the player's intentions or the pair's conventions. The dashboard never guesses these categories for older games.

`bombLoss` and `discardLoss` add up the reductions in the attainable score from losing last copies. The difference between the maximum score, points earned and those two losses counts points still unscored when the game stopped. Games with only a final score can contribute to the score distribution but cannot explain the missing points.

The summary survives turn cleanup. The dashboard reads older traces for face, clue and point-loss breakdowns when available. In local D1 with 100 copies of one 102-turn Rainbow game, the dashboard read 805 rows compared with 12,804 for the four-query local script. The new summary occupied 404 bytes in a 17,941-byte example. Actual costs depend on volume and older traces.

### Turn details

New deals store a bounded sequence in `counts.trace`. Order gives the turn number. Each move includes the acting seat, gap in milliseconds since creation or the previous action, and the pre-turn score, deck size, hints and bomb count. No drag samples, draft clues or layout checkpoints enter this sequence.

* A clue stores its type, value, number of cards touched and how many possible identities it eliminated across the partner's hand.
* A play, bomb or discard stores suit, rank, previous stack level, slot in hand order, age in turns, turns since the last positive clue and counts of remaining possible ranks, colors and identities. A positive color clue can still leave Rainbow possible. The labels none, rank, color and both refer to positive clues. Deductions from other information are reflected in the possibility counts.
* `lost` measures only the additional drop in the reachable score ceiling from losing the last available copy, allowing for already unreachable ranks. Terminal bombs count even when the displayed counter stays capped.

The turn sequence shares the existing outbox write. Cleanup checks database size once daily and uses one update per compacted deal. Local examples with 82 Classic and 102 Rainbow turns used roughly 14–18 KB of JSON per deal, falling to about 600 bytes after cleanup. Allow extra space for indexes and SQLite pages. Check actual billed rows and storage against the [shared budget](cloudflare.md#capacity-and-evidence).

In local D1 a report over 100 copies of a 102-turn Rainbow fixture read 13,202 rows across four queries. Most reads came from expanding turns for the card and clue breakdowns. Run on demand. Check actual row counts before increasing frequency as traffic grows.
