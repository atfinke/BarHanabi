// Private operator report. Only aggregated rows leave D1. No Worker route.
export async function report(query) {
  const recent = "created >= unixepoch('now', 'start of day', '-27 days') * 1000";
  const variant = "CASE WHEN counts->>'$.settings.rainbow' THEN 'rainbow' ELSE 'classic' END";
  const daily = await query(`SELECT date(created/1000,'unixepoch') day, ${variant} variant,
    sum(counts->>'$.rooms') rooms, sum(counts->>'$.filled') filled,
    sum(counts->>'$.started') started, sum(counts->>'$.completed') completed,
    sum(counts->>'$.joins') joins, sum(counts->>'$.reconnects') reconnects,
    sum(counts->>'$.rematches') rematches, sum(counts->>'$.replayed') replayed,
    sum(counts->>'$.exports') exports, sum(counts->>'$.restarts') restarts,
    sum(counts->>'$.rejectedMoves') rejected,
    sum(status='retired' AND counts->>'$.started'=1) abandonments,
    sum(status='playing' AND idle_since<=unixepoch()*1000-1800000 AND counts->>'$.started'=1) inactive,
    sum(status='playing' AND idle_since<=unixepoch()*1000-1800000 AND seen<2 AND counts->>'$.started'=0) unfilled,
    sum(counts->>'$.outcomes.perfect') perfect, sum(counts->>'$.outcomes.strikes') bombEnds,
    sum(counts->>'$.outcomes.deck') deck, sum(counts->>'$.outcomes.forfeit') forfeits,
    sum(counts->>'$.actions.rankClue') rankClues, sum(counts->>'$.actions.colorClue') colorClues,
    sum(counts->>'$.actions.discard') discards, sum(counts->>'$.actions.misplay') bombs,
    sum((counts->>'$.actions.play')+(counts->>'$.actions.misplay')) attempts,
    sum(counts->>'$.turns.samples') turns, sum(counts->>'$.turns.totalMs') elapsed,
    sum(counts->>'$.duration.samples') timed, sum(counts->>'$.duration.totalMs') duration,
    count(counts->>'$.waitMs') waits, sum(counts->>'$.waitMs') waiting
    FROM deals WHERE ${recent} GROUP BY day, variant ORDER BY day`);
  const sum = field => daily.reduce((n, row) => n + (row[field] ?? 0), 0);
  const mean = (field, size) => sum(size) ? Math.round(sum(field) / sum(size)) : null;
  const days = new Map();
  const empty = () => ({ completed: 0, bombs: 0, attempts: 0, bombEnds: 0, cards: [], knowledge: [] });
  const variants = { classic: empty(), rainbow: empty() };
  for (const row of daily) {
    if (!days.has(row.day)) days.set(row.day, { day: row.day, started: 0, completed: 0, bombs: 0 });
    const day = days.get(row.day);
    for (const key of ["started", "completed", "bombs"]) day[key] += row[key];
    variants[row.variant].completed += row.completed;
    variants[row.variant].bombEnds += row.bombEnds;
  }

  // Never infer clues from an actual face. Each card's label describes
  // positive hints the acting player had received before making the play.
  const moves = await query(`SELECT ${variant} variant, t.value->>'$.suit' suit,
    t.value->>'$.rank' rank, t.value->>'$.clue' clue,
    count(*) attempts, sum(t.value->>'$.action'='bomb') bombs
    FROM deals, json_each(counts,'$.trace') t
    WHERE ${recent} AND counts->>'$.completed'=1 AND t.value->>'$.action' IN ('play','bomb')
    GROUP BY variant,suit,rank,clue`);
  for (const { variant, suit, rank, clue, attempts, bombs } of moves) {
    const section = variants[variant];
    const card = section.cards.find(c => c.suit === suit && c.rank === rank);
    const knowledge = section.knowledge.find(c => c.clue === clue);
    if (!card) section.cards.push({ suit, rank, attempts, bombs });
    if (!knowledge) section.knowledge.push({ clue, attempts, bombs });
    for (const bucket of [section, card, knowledge]) {
      if (bucket) { bucket.attempts += attempts; bucket.bombs += bombs; }
    }
  }

  const activity = await query(`WITH seats AS (
    SELECT a.value->>'$.profile' profile, a.value->>'$.source' source, a.value->>'$.day' day
    FROM deals, json_each(counts,'$.arrivals') a WHERE ${recent} AND a.value->>'$.day' IS NOT NULL
  ), visitors AS (
    SELECT profile, count(DISTINCT day) days FROM seats WHERE profile IS NOT NULL GROUP BY profile
  )
  SELECT null source, count(*) profiles, count(*) FILTER (WHERE days>1) returningProfiles, null starts FROM visitors
  UNION ALL SELECT source, null, null, count(*) FROM seats WHERE source IS NOT NULL GROUP BY source`);
  const [{ requests }] = await query("SELECT sum(requests) requests FROM lobby WHERE day >= date('now','-27 days')");
  const totals = ["rooms", "filled", "started", "completed", "joins", "reconnects", "rematches", "replayed",
    "exports", "restarts", "rejected", "abandonments", "inactive", "unfilled", "perfect", "bombEnds", "deck",
    "forfeits", "rankClues", "colorClues", "discards", "bombs", "attempts"];
  return {
    ...Object.fromEntries(totals.map(key => [key, sum(key)])), lobbyRequests: requests,
    turnMs: mean("elapsed", "turns"), durationMs: mean("duration", "timed"), waitMs: mean("waiting", "waits"),
    profiles: activity[0].profiles, returning: activity[0].returningProfiles,
    sources: activity.slice(1).map(({ source, starts }) => ({ source, starts })),
    daily: [...days.values()], variants
  };
}
