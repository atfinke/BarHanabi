/* Only opaque deal IDs and aggregate values. No room codes, seats, hands, or cookies. */
CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY, revision INTEGER NOT NULL, event_seq INTEGER NOT NULL,
  created INTEGER NOT NULL, updated INTEGER NOT NULL, status TEXT NOT NULL,
  idle_since INTEGER, seen INTEGER NOT NULL, counts TEXT NOT NULL CHECK(json_valid(counts))
);
CREATE INDEX IF NOT EXISTS deals_created ON deals(created);
CREATE TABLE IF NOT EXISTS lobby (day TEXT PRIMARY KEY, requests INTEGER NOT NULL);
CREATE VIEW IF NOT EXISTS daily AS
WITH facts AS (
 SELECT date(created/1000, 'unixepoch') AS day,
  sum(counts->>'$.rooms') rooms, sum(counts->>'$.filled') filled,
  count(*) deals, sum(counts->>'$.started') started, sum(counts->>'$.completed') completed,
  sum(status='ended') endings, sum(counts->>'$.outcomes.forfeit') forfeits,
  sum(counts->>'$.rematches') rematches, sum(counts->>'$.restarts') restarts,
  sum(counts->>'$.abandonedByRestart') abandoned, sum(counts->>'$.replayed') replayed,
  sum(counts->>'$.exports') exports, sum(counts->>'$.joins') joins,
  sum(counts->>'$.reconnects') reconnects, sum(counts->>'$.rejectedMoves') rejected,
  sum(counts->>'$.actions.play') plays, sum(counts->>'$.actions.misplay') misses,
  sum(counts->>'$.actions.discard') discards, sum(counts->>'$.actions.rankClue') rank_clues,
  sum(counts->>'$.actions.colorClue') color_clues,
  sum(counts->>'$.turns.totalMs') * 1.0/nullif(sum(counts->>'$.turns.samples'),0) turn_ms,
  sum(counts->>'$.duration.totalMs') * 1.0/nullif(sum(counts->>'$.duration.samples'),0) game_ms
 FROM deals GROUP BY day
)
SELECT *, 1.0*filled/nullif(rooms,0) fill_rate, 1.0*started/nullif(deals,0) start_rate,
  1.0*misses/nullif(plays+misses,0) misplay_rate, 1.0*replayed/nullif(endings,0) replay_rate,
  1.0*rematches/nullif(endings,0) rematch_rate
FROM facts FULL OUTER JOIN lobby USING (day);
CREATE VIEW IF NOT EXISTS distributions AS
 SELECT date(created/1000,'unixepoch') AS day, j.fullkey AS metric, sum(j.atom) AS observations
 FROM deals, json_tree(deals.counts) AS j WHERE j.type='integer'
 AND j.path IN ('$.settings','$.settings.bombs','$.settings.hints','$.scores.classic',
                '$.scores.rainbow','$.seatsAtEnd','$.outcomes','$.turns','$.duration')
 GROUP BY day,metric;
CREATE VIEW IF NOT EXISTS idle AS
 SELECT sum(counts->>'$.started') inactive, sum((counts->>'$.started')=0 AND seen<2) unfilled
 FROM deals WHERE status='playing' AND idle_since <= unixepoch()*1000-1800000;
