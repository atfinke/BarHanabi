# Game logs and statistics

The Node server always collects game data. A single instance writes to `.hanabi-data/<port>/` beside the server, outside the web root. The port separates test servers from the live table. Only the service account should have access. Keep this directory out of static hosting, source control and backups. There is no reporting endpoint.

## Aggregate statistics

An asynchronous snapshot replaces `hanabi-metrics.json` every minute. Counters cover the current process only. A restart begins a new window. A crash can lose the last minute. The summary contains totals and timestamps.

| Field | Meaning |
| --- | --- |
| `since`, `asOf` | Window boundaries in Unix milliseconds |
| `lobbyRequests`, `rooms`, `filled` | GETs of the root page, created rooms and rooms that have seen both seats. GETs include refreshes and crawlers. |
| `joins`, `reconnects` | First stream per seat per room and returns after that seat's last stream closed. Parallel tabs do not add joins. |
| `started`, `completed`, `outcomes` | Deals with a first accepted move, games ending by deck, strikes or perfect score, and counts by reason including forfeits |
| `settings`, `scores`, `seatsAtEnd` | Distributions of validated starting settings per deal, completed scores by variant and distinct seats seen per finished room |
| `actions`, `rejectedMoves` | Accepted rank clues, color clues, successful plays, misplays and discards. Rejections count failed turn attempts against an existing room. |
| `turns`, `duration` | Wall time between consecutive accepted moves and from first move to end, including interruptions. Divide totalMs by samples when samples is positive. |
| `abandonedByRestart`, `inactive`, `unfilled` | Started deals replaced before an ending, started deals idle without connections for 30 minutes, and unstarted rooms idle that long with fewer than two seats seen. The latter two are reversible gauges. |
| `replayed`, `exports`, `rematches`, `restarts` | Deals with an explicit Replay click or CSV request, new deals after an ending, and resets before an ending |

Room fill is `filled / rooms`. Use `rooms + rematches + restarts` as the deal denominator for start rate. For replay and rematch rates divide by the sum of outcomes, including forfeits. Count the first qualifying replay and export per deal. The automatic replay fetch for the score screen is excluded. A replay click is a best-effort signal to the same server and may be lost. Accepted turns and outcomes come from ordered server events. For a misplay rate divide misplays by successful plays plus misplays. Treat empty denominators as missing.

Rematches measure continued play within one room. Measuring unique visitors, cross-day player retention or acquisition attribution would require additional tracking. The current schema deliberately avoids that tracking.
