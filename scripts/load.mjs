// Isolated load rehearsal. Only uses local workerd and a fresh D1 database.
import { performance } from "node:perf_hooks";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { runtime, migrate } from "../test-support/runtime.mjs";
import { connect, table } from "../test-support/table.mjs";

const mf = runtime(undefined, { unlimited: true });
const results = { join: [], move: [], csv: [], reconnect: [], privateBytes: [], sqliteChanges: [] };
const size = Number(process.argv[2] || 12);
assert.ok(Number.isSafeInteger(size) && size > 0 && size <= 60);
let messages = 0;
let opens = 0;
async function timed(key, fn) {
  const before = performance.now();
  const reply = await fn();
  results[key].push(Math.round((performance.now()-before)*10)/10);
  return reply;
}

async function simulate(origin, index) {
  const { room, a, b } = await timed("join", async () => {
    const room = await table(origin, { rainbow: false });
    const [a,b] = await Promise.all(["A","B"].map(seat => connect(origin, room, seat)));
    opens += 2;
    if (!a.room.presence.B) await a.next(p => p.room.presence.B);
    if (!b.room.presence.A) await b.next(p => p.room.presence.A);
    return { room, a, b };
  });
  const { turnId, deal } = a.room;
  const cardId = a.room.players[0].hand[0].id;
  for (let i = 1; i <= 20; i++) {
    a.send(JSON.stringify({ type: "motion", number: i, turnId, deal,
      moves: [{ cardId, x: 18+i, y: 52, rotation: i }] }));
    messages++;
    await wait(50);
  }
  await a.command({ type: "layout-checkpoint", number: 21,
    moves: [{ cardId, x: 38, y: 52, rotation: 20 }] });
  messages++;
  const id = crypto.randomUUID();
  for (let n = 0; n < 42; n++) {
    const [actor, peer] = n % 2 === 0 ? [a,b] : [b,a];
    const packet = { type: "discard", cardId: actor.room.players[n%2].hand[0].id };
    if (n === 0) packet.id = id;
    const ack = await timed("move", () => actor.command(packet));
    messages++;
    assert.ok(!ack.error, ack.error);
    await peer.next(p => p.room?.discard.length === n+1);
    if (!index && !n) {
      for (let retry = 0; retry < 20; retry++) {
        assert.equal((await a.command({ ...packet, turnId, deal })).room.discard.length, 1);
        messages++;
      }
    }
  }
  assert.equal(a.room.endReason, "deck");
  const url = origin + "/api/replay.csv" + room.query + "&deal=" + deal;
  const bytes = await timed("csv", async () => {
    const result = await fetch(url, { headers: { cookie: room.cookie.A } });
    assert.equal(result.status, 200);
    return (await result.text()).length;
  });
  assert.ok(bytes > 50000);
  a.close();
  await once(a, "close");
  const restored = await timed("reconnect", () => connect(origin, room, "A"));
  opens++;
  assert.equal(restored.room.status, "ended");
  const store = await mf.unsafeGetDurableObjectStorage("bar-hanabi-preview", "HanabiRoom", { name: room.code });
  const [row] = await store.exec("SELECT count(*) AS n, sum(length(event)) AS bytes FROM history");
  assert.equal(row.n, 45);
  results.privateBytes.push(row.bytes);
  const [writes] = await store.exec("SELECT total_changes() AS n");
  results.sqliteChanges.push(writes.n);
  b.close();
  restored.close();
}

try {
  const origin = (await mf.ready).origin;
  await migrate(mf);
  const settled = await Promise.allSettled(Array.from({ length: size }, (_,i) => simulate(origin,i)));
  const failures = settled.filter(r => r.status === "rejected");
  console.log({ size, opens, messages, failures: failures.length });
  for (const [phase, samples] of Object.entries(results)) {
    samples.sort((a,b) => a-b);
    console.log(phase, { n: samples.length, p50: samples[Math.floor(samples.length/2)],
      p95: samples[Math.ceil(samples.length*.95)-1], max: samples.at(-1) });
  }
  if (failures.length) throw failures[0].reason;
} finally { await mf.dispose(); }
