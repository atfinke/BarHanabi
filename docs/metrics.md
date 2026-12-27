# Game logs and statistics

The Node server always collects game data. A single instance writes to `.hanabi-data/<port>/` beside the server, outside the web root. The port separates test servers from the live table. Only the service account should have access. Keep this directory out of static hosting, source control and backups. There is no reporting endpoint.

## Private game records

`games.jsonl` contains one JSON object per opening deal, accepted turn and ending. Each record includes the three-digit `roomCode`, a unique `gameId` for the deal, the event sequence, timestamp and type, plus both players and their private cards after the event. Each card includes its ID, color and rank. Turns identify the actor and include the card played or discarded, play success or the clue given. The ending records the reason and score. A final turn and its ending have separate sequence numbers.

Each `playerId` is a random ID assigned to one seat in one room. It follows the seat if players switch, persists across reconnects and rematches, and changes when a code is reused for a new room. The game has no accounts. These IDs cannot measure unique people across rooms.

The server rotates the current file before it exceeds 8 MiB, keeping one previous segment as `games.previous.jsonl`. Retention depends on activity. A restart clears live rooms even if logs remain on disk. Render’s ephemeral filesystem can lose these files on restart or deploy. A disk failure can lose records and produces a warning without blocking play. The log excludes request bodies, invite tags and network addresses. Infrastructure access logs have separate retention and should redact invite paths, query strings and request bodies.

## Aggregate statistics

An asynchronous snapshot replaces `hanabi-metrics.json` every minute. Counters cover the current process only. A restart begins a new window. A crash can lose the last minute. The summary contains totals and timestamps. Detailed records stay in the separate log.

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
