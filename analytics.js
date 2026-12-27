const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

// Each ID belongs to one seat in one room across rematches. Keep these
// fields out of the client-visible player and replay objects.
function gameRecord(room, game, event) {
  const { seq, at, type, actorSeat, hands, cardId, playable, clue, reason, score } = event;
  return {
    roomCode: room.code, gameId: game.id, seq, at, type, actorSeat,
    playerId: game.playerIds[actorSeat], cardId, playable, clue, reason, score,
    players: Object.entries(hands).map(([seat, hand]) => ({
      seat, playerId: game.playerIds[seat],
      cards: hand.map(({ id, color, rank }) => ({ id, color, rank }))
    }))
  };
}

function createMetrics(rooms, record, now = Date.now) {
  const games = new WeakMap();
  const counts = {
    schema: 1, since: now(), lobbyRequests: 0, rooms: 0, filled: 0, started: 0,
    joins: 0, reconnects: 0, restarts: 0, rematches: 0, replayed: 0, exports: 0,
    rejectedMoves: 0, abandonedByRestart: 0, completed: 0,
    actions: { rankClue: 0, colorClue: 0, play: 0, discard: 0, misplay: 0 },
    outcomes: { perfect: 0, deck: 0, strikes: 0, forfeit: 0 },
    settings: { classic: 0, rainbow: 0, hints: {}, bombs: {} },
    scores: { classic: {}, rainbow: {} }, seatsAtEnd: { 0: 0, 1: 0, 2: 0 },
    turns: { samples: 0, totalMs: 0, over60s: 0 }, duration: { samples: 0, totalMs: 0 }
  };
  function increment(map, key) { map[key] = (map[key] || 0) + 1; }
  function begin(room, previous) {
    const old = games.get(previous);
    if (!old) counts.rooms++;
    else if (previous.status === "ended") counts.rematches++;
    else {
      counts.restarts++;
      if (old.started) counts.abandonedByRestart++;
    }
    const { includeRainbow, maxBombs, maxHints } = room.settings;
    counts.settings[includeRainbow ? "rainbow" : "classic"]++;
    increment(counts.settings.hints, maxHints);
    increment(counts.settings.bombs, maxBombs);
    games.set(room, {
      id: randomUUID(),
      playerIds: old?.playerIds || { A: randomUUID(), B: randomUUID() },
      connection: old?.connection || { seen: new Set(), online: new Set(), lastExit: room.createdAt },
      seq: 0, started: false, replayed: false, exported: false, finished: false
    });
    accepted(room);
  }
  function connected(room, seat) {
    const { connection } = games.get(room);
    if (connection.online.has(seat)) return;
    if (connection.seen.has(seat)) counts.reconnects++;
    else {
      counts.joins++;
      connection.seen.add(seat);
      if (connection.seen.size === 2) counts.filled++;
    }
    connection.online.add(seat);
  }
  function disconnected(room, seat) {
    const { connection } = games.get(room);
    connection.online.delete(seat);
    if (!connection.online.size) connection.lastExit = now();
  }
  // Consume only newly committed turns. A terminal turn precedes its
  // end-game record, including when both are committed by the same action.
  function accepted(room) {
    const game = games.get(room);
    if (game.finished) return;
    const events = room.actionEvents;
    for (const event of events.slice(-2)) {
      if (event.seq <= game.seq) continue;
      game.seq = event.seq;
      record(gameRecord(room, game, event));
      if (event.type === "end-game") {
        game.finished = true;
        counts.outcomes[room.endReason]++;
        increment(counts.seatsAtEnd, game.connection.seen.size);
        if (room.endReason !== "forfeit") {
          counts.completed++;
          increment(counts.scores[room.settings.includeRainbow ? "rainbow" : "classic"], event.score);
        }
        if (game.started) {
          counts.duration.samples++;
          counts.duration.totalMs += Math.max(0, room.endedAt - game.first);
        }
        break;
      }
      if (!["give-clue", "play", "discard"].includes(event.type)) continue;
      if (!game.started) {
        counts.started++;
        game.started = true;
        game.first = event.at;
      } else {
        const ms = Math.max(0, event.at - game.last);
        counts.turns.samples++;
        counts.turns.totalMs += ms;
        if (ms > 60000) counts.turns.over60s++;
      }
      game.last = event.at;
      if (event.type === "give-clue") counts.actions[event.clue.kind === "rank" ? "rankClue" : "colorClue"]++;
      else if (event.type === "discard") counts.actions.discard++;
      else counts.actions[event.playable ? "play" : "misplay"]++;
    }
  }
  function replay(room, exportCsv = false) {
    const game = games.get(room);
    if (!game?.finished) return;
    const key = exportCsv ? "exported" : "replayed";
    if (game[key]) return;
    game[key] = true;
    counts[exportCsv ? "exports" : "replayed"]++;
  }
  function report() {
    const asOf = now();
    let inactive = 0, unfilled = 0;
    for (const room of rooms.values()) {
      const game = games.get(room);
      if (!game || game.finished || game.connection.online.size) continue;
      if (asOf - Math.max(game.last || room.createdAt, game.connection.lastExit) < 1800000) continue;
      if (game.started) inactive++;
      else if (game.connection.seen.size < 2) unfilled++;
    }
    return { ...counts, asOf, inactive, unfilled };
  }
  return { begin, connected, disconnected, accepted, replay, report,
    lobby() { counts.lobbyRequests++; },
    rejected() { counts.rejectedMoves++; }
  };
}

// Serialize appends and rotation without waiting for disk during a move.
// Keep the current segment and one previous segment on the server.
function gameLog(dir) {
  const file = path.join(dir, "games.jsonl");
  let pending = Promise.resolve();
  let size;
  return (record) => {
    const line = JSON.stringify(record) + "\n";
    const length = Buffer.byteLength(line);
    pending = pending.then(async () => {
      if (size === undefined) {
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        try {
          size = (await fs.stat(file)).size;
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          size = 0;
        }
      }
      if (size + length > 8 * 1024 * 1024) {
        await fs.rename(file, path.join(dir, "games.previous.jsonl"));
        size = 0;
      }
      await fs.appendFile(file, line, { mode: 0o600 });
      size += length;
    }).catch(() => {
      size = undefined;
      console.warn("Could not save game activity.");
    });
  };
}

function startMetrics(rooms, port) {
  const dir = path.join(__dirname, ".hanabi-data", String(Number(port)));
  const file = path.join(dir, "hanabi-metrics.json");
  const metrics = createMetrics(rooms, gameLog(dir));
  let busy = false;
  const flush = async () => {
    if (busy) return;
    busy = true;
    try {
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const pending = file + ".tmp";
      await fs.writeFile(pending, JSON.stringify(metrics.report(), null, 2) + "\n", { mode: 0o600 });
      await fs.rename(pending, file);
    } catch {
      console.warn("Could not save aggregate game statistics.");
    } finally {
      busy = false;
    }
  };
  setInterval(flush, 60000).unref();
  flush();
  return metrics;
}

module.exports = { createMetrics, startMetrics };
