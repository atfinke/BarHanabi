const test = require("node:test");
const assert = require("node:assert/strict");
const { createMetrics } = require("../analytics");

test("counts accepted turns and endings once across retries and reconnects", () => {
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
  const stats = createMetrics(rooms, () => 2000000);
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
});
