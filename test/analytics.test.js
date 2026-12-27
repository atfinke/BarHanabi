const test = require("node:test");
const assert = require("node:assert/strict");
const { createMetrics } = require("../analytics");
const { makeRoom, handleAction } = require("../server");

test("play confidence uses the pre-turn possibilities and distinguishes losing a point from a bomb", () => {
  const room = makeRoom("123", { rainbow: true });
  const [a, b] = room.players.map(player => player.hand);
  function place(hand, index, color, rank) {
    const other = [...a, ...b, ...room.deck].find(c => c.rank === rank && c.color === color);
    other.rank = hand[index].rank;
    other.color = hand[index].color;
    Object.assign(hand[index], { color, rank });
  }
  place(b, 0, "red", 1);
  place(a, 0, "green", 2);
  place(b, 1, "rainbow", 5);
  const five = b[1].id;
  const stats = createMetrics(new Map());
  stats.begin(room);
  const move = action => {
    handleAction(room, { viewerSeat: room.turnSeat, ...action });
    stats.accepted(room);
  };
  move({ type: "give-clue", clue: { kind: "rank", value: 1 }, cardIds: b.filter(c => c.rank === 1).map(c => c.id) });
  // The clue doesn't identify a color, but every one is playable.
  move({ type: "play", cardId: b[0].id });
  move({ type: "play", cardId: a[0].id });
  move({ type: "discard", cardId: five });
  const { strategy } = stats.snapshot(room).counts;
  assert.deepEqual(strategy.plays.safe, [1, 0]);
  assert.deepEqual(strategy.plays.risk, [1, 1]);
  assert.deepEqual(strategy.plays.rank, [1, 0]);
  assert.deepEqual(strategy.plays.none, [1, 1]);
  assert.equal(strategy.bombLoss, 0);
  assert.equal(strategy.discardLoss, 1);
});

test("logs each deal and accepted turn once with private hands, keeping the summary separate", () => {
  const hands = {
    A: [{ id: "secret card", color: "green", rank: 5, layout: { x: 10 } }],
    B: [{ id: "other card", color: "blue", rank: 1 }]
  };
  const start = { seq: 1, at: 1000, type: "start", hands };
  const room = {
    code: "047", createdAt: 1000, status: "playing", settings: { includeRainbow: false, maxHints: 8, maxBombs: 3 },
    actionEvents: [start]
  };
  const rooms = new Map([[room.code, room]]);
  const records = [];
  const stats = createMetrics(rooms, entry => records.push(entry), () => 2000000);
  stats.begin(room);
  stats.connected(room, "A");
  stats.connected(room, "A");
  stats.connected(room, "B");
  stats.disconnected(room, "B");
  stats.connected(room, "B");
  for (const action of [
    { type: "give-clue", clue: { kind: "rank" } },
    { type: "play", playable: true, card: { id: "secret card" } },
    { type: "discard" }
  ]) {
    const seq = room.actionEvents.length + 1;
    room.actionEvents.push({ seq, at: seq * 1000, hands, actorSeat: seq % 2 ? "B" : "A", ...action });
    stats.accepted(room);
    stats.accepted(room);
  }
  stats.rejected();
  const finalHands = { A: hands.A, B: [] };
  room.actionEvents.push(
    { seq: 5, at: 5000, type: "play", actorSeat: "B", playable: false, hands: finalHands },
    { seq: 6, at: 5000, type: "end-game", score: 1, reason: "strikes", hands: finalHands }
  );
  Object.assign(room, { status: "ended", endedAt: 5000, endReason: "strikes" });
  stats.accepted(room);
  stats.accepted(room);
  stats.replay(room);
  stats.replay(room);
  const fresh = { ...room, status: "playing", actionEvents: [start] };
  stats.begin(fresh, room);
  const result = stats.report();
  assert.deepEqual(result.actions, { rankClue: 1, colorClue: 0, play: 1, discard: 1, misplay: 1 });
  assert.deepEqual(result.turns, { samples: 3, totalMs: 3000, over60s: 0 });
  assert.deepEqual(result.scores.classic, { 1: 1 });
  assert.deepEqual([result.joins, result.filled, result.reconnects, result.rejectedMoves], [2, 1, 1, 1]);
  assert.deepEqual([result.started, result.completed, result.replayed, result.rematches], [1, 1, 1, 1]);
  assert.doesNotMatch(JSON.stringify(result), /secret|playerId|roomCode/);
  assert.deepEqual(records.map(r => r.seq), [1, 2, 3, 4, 5, 6, 1]);
  assert.ok(records.every(r => r.roomCode === "047"));
  const [a, b] = records[0].players;
  assert.ok(a.playerId && b.playerId && a.playerId !== b.playerId);
  assert.deepEqual(a.cards, [{ id: "secret card", color: "green", rank: 5 }]);
  assert.deepEqual(b.cards, hands.B);
  assert.equal(records[1].playerId, a.playerId);
  assert.equal(records[4].playerId, b.playerId);
  assert.deepEqual(records[4].players[1].cards, []);
  assert.equal(records[5].reason, "strikes");
  assert.equal(records[6].players[1].playerId, b.playerId);
  assert.notEqual(records[6].gameId, records[0].gameId);
  stats.begin({ ...fresh });
  assert.notEqual(records[7].players[1].playerId, b.playerId);
});
