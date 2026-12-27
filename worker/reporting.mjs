// A durable outbox replaces the previous projection for a deal before any network I/O.
// Wakeups and a crash between D1 commit and local deletion are safe to retry.
const UPSERT = `INSERT INTO deals(id,revision,event_seq,created,updated,status,idle_since,seen,counts)
  VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
  revision=excluded.revision,event_seq=excluded.event_seq,updated=excluded.updated,
  status=excluded.status,idle_since=excluded.idle_since,seen=excluded.seen,counts=excluded.counts
  WHERE excluded.revision > deals.revision AND excluded.event_seq >= deals.event_seq`;

export function project(sql, state, status = state.room.status) {
  const { room, metrics: { game, counts } } = state;
  const { seen, online, lastExit } = game.connection;
  const idle = online.length ? null : Math.max(lastExit, game.last || room.createdAt);
  const revision = ++state.revision;
  const values = [game.id, revision, game.seq, room.createdAt, Date.now(), status, idle, seen.length, JSON.stringify(counts)];
  sql.exec(`INSERT INTO outbox(id,revision,payload,due,attempt) VALUES (?,?,?,?,0)
    ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,
    due=coalesce(outbox.due,excluded.due), attempt=coalesce(outbox.attempt,0)`,
    game.id, revision, JSON.stringify(values), Date.now() + 5000);
}

export async function flush(sql, db) {
  const batch = sql.exec("SELECT * FROM outbox WHERE due<=? ORDER BY due LIMIT 16", Date.now()).toArray();
  if (!batch.length) return;
  try {
    await db.batch(batch.map(row => db.prepare(UPSERT).bind(...JSON.parse(row.payload))));
  } catch {
    console.error({ event: "summary_retry", size: batch.length });
    for (const { id, revision, attempt } of batch) {
      const delay = [15000, 60000, 300000, 3600000, 21600000, 86400000][attempt];
      // Leave exhausted rows recoverable. A new event for this deal restarts delivery.
      sql.exec("UPDATE outbox SET due=?,attempt=? WHERE id=? AND revision=?",
        delay ? Date.now() + delay : null, delay ? attempt + 1 : null, id, revision);
      if (!delay) console.error({ event: "summary_paused" });
    }
    return;
  }
  for (const { id, revision } of batch) {
    sql.exec("DELETE FROM outbox WHERE id=? AND revision=?", id, revision);
  }
}

export async function recordLobby(db) {
  try {
    await db.prepare(`INSERT INTO lobby VALUES(date('now'),1)
      ON CONFLICT(day) DO UPDATE SET requests=requests+1`).run();
  } catch {
    console.error({ event: "lobby_metric_unavailable" });
  }
}

// Preserve counts and repeat-play data. Only compact older, bulky turn histories
// when D1 is approaching the 500 MB Free limit. Bound work per scheduled run.
export async function pruneReports(db, thresholdBytes = 400_000_000) {
  const { meta } = await db.prepare("SELECT 1").run();
  if (!(meta.size_after >= thresholdBytes)) return;
  await db.prepare(`UPDATE deals SET counts=json_remove(counts, '$.trace')
    WHERE id IN (SELECT id FROM deals WHERE created < unixepoch('now','-35 days')*1000
      AND json_type(counts, '$.trace') IS NOT NULL ORDER BY created LIMIT 500)`).run();
}
