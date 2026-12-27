import test from "node:test";
import assert from "node:assert/strict";
import { pack, unpack } from "../worker/checkpoints.mjs";
import engine from "../server.js";

test("compacted checkpoints reproduce the complete pre-action CSV and both perspectives", () => {
  const room = engine.makeRoom("047", { rainbow: false });
  let number = 0;
  while (room.status === "playing") {
    const seat = room.turnSeat;
    const cardId = room.players.find(p => p.seat === seat).hand[0].id;
    for (const x of [20, 45]) {
      engine.handleAction(room, { type: "move-card", seat, cardId, x, y: 50, rotation: -88 });
      engine.handleAction(room, { type: "layout-checkpoint", seat });
    }
    if (++number % 5 === 0) {
      const cards = room.players.find(p => p.seat !== seat).hand;
      const value = cards[0].rank;
      const cardIds = cards.filter(c => c.rank === value).map(c => c.id);
      engine.handleAction(room, { type: "give-clue", seat, cardIds, clue: { kind: "rank", value } });
    } else {
      engine.handleAction(room, { type: "discard", seat, cardId });
    }
  }
  const restored = { ...room, actionEvents: [], layoutEvents: [] };
  let last;
  for (const event of [...room.actionEvents, ...room.layoutEvents].sort((a,b) => a.seq - b.seq)) {
    last = unpack(pack(event), last);
    (last.type === "layout" ? restored.layoutEvents : restored.actionEvents).push(last);
  }
  assert.equal(engine.replayCsv(restored), engine.replayCsv(room));
  assert.deepEqual(engine.replayState(restored), engine.replayState(room));
});
