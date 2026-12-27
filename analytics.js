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
      id: crypto.randomUUID(),
      playerIds: old?.playerIds || { A: crypto.randomUUID(), B: crypto.randomUUID() },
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
      record?.(gameRecord(room, game, event));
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
  // The room stores this cursor alongside the accepted events. Rematches share
  // seat IDs and connection history, but start a new set of deal counters.
  function snapshot(room) {
    const game = games.get(room);
    const { seen, online, lastExit } = game.connection;
    return { counts, game: { ...game, connection: { seen: [...seen], online: [...online], lastExit } } };
  }
  function restore(room, saved, carryCounts = true) {
    if (carryCounts) Object.assign(counts, saved.counts);
    const { seen, online, lastExit } = saved.game.connection;
    games.set(room, { ...saved.game, connection: { seen: new Set(seen), online: new Set(online), lastExit } });
  }
  return { begin, connected, disconnected, accepted, replay, report, snapshot, restore,
    lobby() { counts.lobbyRequests++; },
    rejected() { counts.rejectedMoves++; }
  };
}

module.exports = { createMetrics };
