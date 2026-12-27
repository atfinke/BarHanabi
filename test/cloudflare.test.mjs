import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtime, migrate } from "../test-support/runtime.mjs";
import { table, connect } from "../test-support/table.mjs";
import { report } from "../scripts/stats.mjs";
import { pruneReports } from "../worker/reporting.mjs";

async function start(t) {
  const root = await mkdtemp(join(tmpdir(), "hanabi-test-"));
  const app = {};
  app.boot = async () => {
    app.mf = runtime(root);
    app.origin = (await app.mf.ready).origin;
    app.db = await migrate(app.mf);
  };
  app.storage = (name) => app.mf.unsafeGetDurableObjectStorage("bar-hanabi", "HanabiRoom", { name });
  t.after(async () => {
    await app.mf.dispose();
    await rm(root, { recursive: true, force: true });
  });
  await app.boot();
  return app;
}

test("real Worker serves safe metadata, claims seats once and never exposes faces via IDs", async t => {
  const { origin } = await start(t);
  const home = await (await fetch(origin)).text();
  const room = await table(origin);
  const { code, roomId, query, cookie } = room;
  const invite = await fetch(origin + "/join/" + code + "/" + room.inviteTag);
  assert.match(invite.headers.get("x-robots-tag"), /noindex/);
  assert.equal(invite.headers.get("x-frame-options"), "SAMEORIGIN");
  const html = await invite.text();
  assert.ok(!html.includes(roomId) && !html.includes(room.inviteTag));
  assert.equal(html, await (await fetch(origin + "/join/000/invalid")).text());
  const graph = JSON.parse(home.match(/type="application\/ld\+json">([^<]+)</)[1]);
  assert.equal(graph.url, "https://hanabi.andrewfinke.com/");
  assert.equal(graph.numberOfPlayers.value, 2);
  for (const [page, caption] of [[home, "Bar Hanabi · Play Hanabi online for two"], [html, "Join my game"]]) {
    assert.match(page, /<title>Bar Hanabi<\/title>/);
    assert.equal(page.match(/property="og:title" content="([^"]+)"/)[1], caption);
    assert.equal(page.match(/name="twitter:title" content="([^"]+)"/)[1], caption);
    const image = new URL(page.match(/property="og:image" content="([^"]+)"/)[1]);
    assert.equal(image.href, "https://hanabi.andrewfinke.com/assets/invite-preview.png");
    assert.equal(page.match(/name="twitter:image" content="([^"]+)"/)[1], image.href);
    const bytes = Buffer.from(await (await fetch(origin + image.pathname)).arrayBuffer());
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 630);
  }
  assert.equal((await fetch(origin + room.claim, { method: "POST", headers: { origin } })).status, 409);
  assert.equal((await fetch(origin + room.claim, { method: "POST", headers: { origin: "https://other.example" } })).status, 403);
  const info = await (await fetch(origin + "/api/rooms" + query, { headers: { cookie: cookie.A } })).json();
  assert.equal(info.seat, "A");
  const partner = await (await fetch(origin + "/api/rooms" + query, { headers: { cookie: cookie.B } })).json();
  assert.equal(partner.seat, "B");
  const a = await connect(origin, room, "A", "&seat=B");
  assert.deepEqual(a.room.presence, { A: true, B: false });
  assert.ok(!JSON.stringify(a.room).includes("playerId"));
  for (const card of a.room.players[0].hand) {
    assert.equal(card.color, undefined);
    assert.equal(card.rank, undefined);
    assert.match(card.id, /^[0-9a-f-]{36}$/);
  }
  assert.equal((await fetch(origin + "/api/replay" + query)).status, 403);
  assert.equal((await fetch(origin + "/api/replay" + query, { headers: { cookie: cookie.A } })).status, 409);
  const b = await connect(origin, room, "B");
  await a.next(p => p.room.presence.B);
  assert.deepEqual(a.room.presence, { A: true, B: true });
  assert.deepEqual(b.room.presence, a.room.presence);
  assert.equal(b.room.players[0].hand[0].id, a.room.players[0].hand[0].id);
  assert.ok(b.room.players[0].hand[0].color);
  const rejected = await b.command({ type: "discard", viewerSeat: "A", cardId: a.room.players[0].hand[0].id });
  assert.match(rejected.error, /Not your turn/);
  b.close();
  await a.next(p => !p.room.presence.B);
  assert.deepEqual(a.room.presence, { A: true, B: false });
  a.close();
});

test("motion is transient, release is atomic and committed turns survive a cold restart", async t => {
  const app = await start(t);
  const room = await table(app.origin);
  const a = await connect(app.origin, room, "A");
  const b = await connect(app.origin, room, "B");
  await a.next(p => p.room.presence.B);
  const storage = await app.storage(room.code);
  const history = () => storage.exec("SELECT * FROM history ORDER BY seq");
  const initial = await storage.exec("SELECT data FROM current");
  const { turnId, deal } = a.room;
  const moves = a.room.players[0].hand.map((c,i) => ({ cardId: c.id, x: 15 + i*16, y: 51, rotation: 88 }));
  const frame = { type: "motion", number: 1, moves, turnId, deal };
  a.send(JSON.stringify(frame));
  const motion = await b.next(p => p.type === "motion");
  assert.equal(motion.moves.length, 5);
  assert.deepEqual(await storage.exec("SELECT data FROM current"), initial);
  assert.equal((await history()).length, 1);
  const final = await a.command({ type: "layout-checkpoint", number: 2, moves });
  assert.equal(final.room.players[0].hand[0].layout.rotation, 88);
  assert.equal((await history()).length, 2);
  a.send(JSON.stringify(frame));
  const discard = { type: "discard", cardId: moves[0].cardId, id: crypto.randomUUID(), turnId, deal };
  const accepted = await a.command(discard);
  assert.equal(accepted.room.turnSeat, "B");
  assert.equal(accepted.room.discard.length, 1);
  assert.equal((await a.command(discard)).room.discard.length, 1);
  assert.equal((await history()).length, 3);
  a.close();
  b.close();
  await Promise.all([once(a, "close"), once(b, "close")]);
  await app.mf.dispose();
  await app.boot();
  const resumed = await connect(app.origin, room, "A");
  assert.equal(resumed.room.players[0].hand[0].layout.rotation, 88);
  assert.equal(resumed.room.turnId, accepted.room.turnId);
  assert.equal((await resumed.command(discard)).room.discard.length, 1);
  resumed.close();
});

test("rematch keeps private seat IDs, replay and CSV. D1 retries converge once per deal", async t => {
  const app = await start(t);
  const { origin, db } = app;
  const room = await table(origin, { rainbow: false });
  const storage = await app.storage(room.code);
  const a = await connect(origin, room, "A");
  const b = await connect(origin, room, "B");
  await a.next(p => p.room.presence.B);
  const { deal } = a.room;
  const cards = a.room.players[1].hand;
  const value = cards[0].rank;
  const cardIds = cards.filter(c => c.rank === value).map(c => c.id);
  const preview = { turnId: a.room.turnId, deal, type: "clue-selection", cardIds, previewNumber: 4 };
  a.send(JSON.stringify(preview));
  await b.next(p => p.room?.previewNumber === 4);
  a.send(JSON.stringify({ ...preview, previewNumber: 2, cardIds: [] }));
  const action = await a.command({ type: "give-clue", cardIds, clue: { kind: "rank", value } });
  assert.equal(action.room.hints, 7);
  await b.next(p => p.room.turnSeat === "B");
  const rejected = { type: "discard", cardId: "no-such-card", id: crypto.randomUUID() };
  assert.ok((await b.command(rejected)).error);
  assert.ok((await b.command(rejected)).error);
  await b.command({ type: "discard", cardId: cards[0].id });
  await a.next(p => p.room.discard.length);
  await a.command({ type: "forfeit" });
  const replay = (suffix = "", method = "GET") => fetch(origin + "/api/replay" + suffix + room.query + "&deal=" + deal,
    { headers: { cookie: room.cookie.A, origin }, method });
  const full = await (await replay()).json();
  assert.deepEqual(full.actionEvents.map(e => e.type), ["start", "give-clue", "discard", "end-game"]);
  assert.equal(full.actionEvents[0].hands.B[0].color, cards[0].color);
  assert.doesNotMatch(JSON.stringify(full), /playerId|inviteTag|cookie/);
  for (let i = 0; i < 2; i++) assert.equal((await replay("-view", "POST")).status, 204);
  const csv = await (await replay(".csv")).text();
  assert.match(csv, /give-clue/);
  const reset = { id: crypto.randomUUID(), type: "reset", deal, turnId: a.room.turnId };
  const firstReset = await a.command(reset);
  assert.notEqual(firstReset.room.deal, deal);
  const currentRoom = await (await fetch(origin + "/api/rooms" + room.query)).json();
  assert.equal(currentRoom.roomId, room.roomId);
  assert.equal(currentRoom.inviteTag, room.inviteTag);
  assert.equal((await a.command(reset)).room.deal, firstReset.room.deal);
  assert.deepEqual(await (await replay()).json(), full);
  assert.equal(await (await replay(".csv")).text(), csv);
  const [saved] = await storage.exec("SELECT data FROM archives");
  const [current] = await storage.exec("SELECT data FROM current");
  assert.deepEqual(JSON.parse(saved.data).metrics.game.playerIds, JSON.parse(current.data).metrics.game.playerIds);
  const pending = await storage.exec("SELECT * FROM outbox");
  assert.equal(pending.length, 2);
  assert.doesNotMatch(JSON.stringify(pending), /players|playerId|inviteTag|roomCode|cardId/);
  // A failure at D1 cannot prevent the foreground turn from being committed.
  await db.prepare("ALTER TABLE deals RENAME TO unavailable").run();
  await b.next(p => p.room.deal !== deal);
  assert.equal((await b.command({ type: "discard", cardId: b.room.players[1].hand[0].id })).room.turnSeat, "A");
  for (let i = 0; i < 50; i++) {
    if ((await storage.exec("SELECT attempt FROM outbox WHERE attempt>0")).length) break;
    await delay(200);
  }
  assert.ok((await storage.exec("SELECT attempt FROM outbox WHERE attempt>0")).length);
  await db.prepare("ALTER TABLE unavailable RENAME TO deals").run();
  for (let i = 0; i < 48; i++) {
    if ((await storage.exec("SELECT id FROM outbox")).length === 0) break;
    await delay(500);
  }
  assert.equal((await storage.exec("SELECT id FROM outbox")).length, 0);
  const totals = await db.prepare("SELECT * FROM daily").first();
  for (const [key, value] of Object.entries({ rooms: 1, filled: 1, joins: 2, deals: 2, started: 2,
    discards: 2, rank_clues: 1, rejected: 1, replayed: 1, exports: 1, rematches: 1, completed: 0, forfeits: 1 })) {
    assert.equal(totals[key], value, key);
  }
  assert.equal(totals.misplay_rate, null);
  const summary = await report(async sql => (await db.prepare(sql).all()).results);
  assert.equal(summary.replayed, 1);
  assert.equal(summary.variants.classic.attempts, 0);
  const counts = JSON.parse((await db.prepare("SELECT counts FROM deals WHERE id=?").bind(deal).first()).counts);
  assert.deepEqual(counts.trace.map(t => t.action), ["clue", "discard"]);
  assert.equal(counts.trace[1].clue, "rank");
  assert.equal(counts.trace[1].sinceClue, 1);
  assert.ok((await db.prepare("SELECT * FROM distributions").all()).results.length);
  a.close(); b.close();
});

test("private breakdown counts the terminal bomb once and preserves summaries under storage pressure", async t => {
  const { db } = await start(t);
  const { createMetrics } = await import("../analytics.js");
  const { makeRoom, handleAction } = await import("../server.js");
  const room = makeRoom("123", { rainbow: false, bombs: 0 });
  const metrics = createMetrics(new Map());
  metrics.begin(room);
  const { counts } = metrics.snapshot(room);
  const profile = crypto.randomUUID();
  counts.arrivals = { A: { profile, source: "github" } };
  // Move the unique red five into B's hand without changing the deck composition.
  const target = room.players[1].hand;
  const isFive = card => card.color === "red" && card.rank === 5;
  const pile = [room.deck, ...room.players.map(p => p.hand)].find(cards => cards.some(isFive));
  const i = pile.findIndex(isFive);
  [target[0], pile[i]] = [pile[i], target[0]];
  handleAction(room, { type: "give-clue", viewerSeat: "A", clue: { kind: "rank", value: 5 },
    cardIds: target.filter(c => c.rank === 5).map(c => c.id) });
  metrics.accepted(room);
  handleAction(room, { type: "play", viewerSeat: "B", cardId: target[0].id });
  metrics.accepted(room);
  metrics.accepted(room);
  assert.equal(counts.trace[1].lost, 1);
  assert.equal(counts.trace[1].bombs, 0);
  await db.prepare("INSERT INTO deals VALUES('fixture',1,4,?,?,'ended',NULL,2,?)")
    .bind(room.createdAt, Date.now(), JSON.stringify(counts)).run();
  const result = await report(async sql => (await db.prepare(sql).all()).results);
  assert.equal(result.profiles, 1);
  assert.ok(!JSON.stringify(result).includes(profile));
  assert.deepEqual(result.sources, [{ source: "github", starts: 1 }]);
  assert.equal(result.bombEnds, 1);
  assert.deepEqual(result.variants.classic.cards, [{ suit: "red", rank: 5, attempts: 1, bombs: 1 }]);
  assert.deepEqual(result.variants.classic.knowledge, [{ clue: "rank", attempts: 1, bombs: 1 }]);
  await db.prepare("UPDATE deals SET created=unixepoch('now','-366 days')*1000").run();
  await pruneReports(db);
  const retained = JSON.parse((await db.prepare("SELECT counts FROM deals").first()).counts);
  assert.equal(retained.trace.length, 2);
  await pruneReports(db, 0);
  const saved = JSON.parse((await db.prepare("SELECT counts FROM deals").first()).counts);
  assert.equal(saved.trace, undefined);
  assert.equal(saved.arrivals.A.profile, profile);
  assert.equal(saved.actions.misplay, 1);
  assert.deepEqual(saved.strategy.plays, { blocked: [1, 1], red5: [1, 1], rank: [1, 1] });
  assert.equal(saved.strategy.bombLoss, 1);
});

test("duplicate tabs share a seat, a dropped drag rolls back, and unrelated tables stay independent", async t => {
  const { origin, storage } = await start(t);
  const [room, other] = await Promise.all([table(origin), table(origin)]);
  assert.match(room.code, /^\d{3}$/);
  assert.notEqual(room.code, other.code);
  assert.notEqual(room.roomId, other.roomId);
  const a = await connect(origin, room, "A");
  const tab = await connect(origin, room, "A");
  const b = await connect(origin, room, "B");
  const isolated = await connect(origin, other, "A");
  const { turnId, deal } = a.room;
  const original = a.room.players[0].hand[0];
  const frame = { type: "motion", deal, turnId, number: 1,
    moves: [{ cardId: original.id, x: 78, y: 56, rotation: -90 }] };
  a.send(JSON.stringify(frame));
  await b.next(p => p.type === "motion");
  a.close();
  const snapshot = await b.next(p => p.room);
  assert.equal(snapshot.room.presence.A, true);
  assert.equal(snapshot.room.players[0].hand[0].layout.x, original.layout.x);
  const store = await storage(room.code);
  const [row] = await store.exec("SELECT data FROM current");
  const { counts } = JSON.parse(row.data).metrics;
  assert.equal(counts.joins, 2);
  assert.equal(counts.reconnects, 0);
  assert.equal(isolated.room.presence.B, false);
  assert.equal(isolated.packets.length, 0);
  tab.close(); b.close(); isolated.close();
});

test("stale invitations, cross-origin upgrades, credentials for another room and stale turns fail closed", async t => {
  const { origin } = await start(t);
  const room = await table(origin);
  const headers = { origin, cookie: room.cookie.A };
  const upgraded = { ...headers, upgrade: "websocket" };
  const stale = await fetch(origin + room.claim.replace(room.inviteTag, "a-bad-tag"), { method: "POST", headers });
  assert.equal(stale.status, 409);
  const { default: WebSocket } = await import("ws");
  async function reject(requestHeaders, query, expected) {
    const ws = new WebSocket(origin.replace(/^http/, "ws") + "/events" + query, { headers: requestHeaders });
    const [, response] = await once(ws, "unexpected-response");
    assert.equal(response.statusCode, expected);
    response.resume();
  }
  await reject({ ...upgraded, origin: "https://unrelated.example" }, room.query, 403);
  await reject({ ...upgraded, cookie: "none" }, room.query, 403);
  await reject(upgraded, room.query.replace(room.roomId, "expired"), 409);
  const a = await connect(origin, room, "A");
  const b = await connect(origin, room, "B");
  const { turnId, deal } = a.room;
  const cardId = a.room.players[0].hand[0].id;
  await a.command({ type: "discard", cardId });
  await b.next(p => p.room?.turnSeat === "B");
  const late = { type: "layout-checkpoint", number: 37, turnId, deal,
    moves: [{ cardId: a.room.players[0].hand[0].id, x: 60, y: 53, rotation: 60 }] };
  assert.ok((await a.command(late)).error);
  assert.notEqual(a.room.players[0].hand[0].layout.x, 60);
  assert.ok((await a.command({ type: "reset", turnId, deal })).error);
  assert.equal(a.room.discard.length, 1);
  a.close(); b.close();
});

test("failed local commit never acknowledges a move and retry is safe", async t => {
  const app = await start(t);
  const room = await table(app.origin);
  const a = await connect(app.origin, room, "A");
  const db = await app.storage(room.code);
  const { turnId, deal } = a.room;
  const action = { id: crypto.randomUUID(), type: "discard", cardId: a.room.players[0].hand[0].id, turnId, deal };
  await db.exec("CREATE TRIGGER fail_save BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT,'simulated write limit'); END");
  a.send(JSON.stringify(action));
  await delay(350);
  assert.ok(!a.packets.some(p => p.id === action.id && !p.error));
  assert.equal((await db.exec("SELECT * FROM history")).length, 1);
  assert.equal((await db.exec("SELECT * FROM receipts")).length, 0);
  await db.exec("DROP TRIGGER fail_save");
  a.close();
  const resumed = await connect(app.origin, room, "A");
  assert.equal(resumed.room.turnId, turnId);
  assert.equal((await resumed.command(action)).room.discard.length, 1);
  resumed.close();
});

test("an expired room stops accepting invites but its archived replay still requires the seat cookie", async t => {
  const app = await start(t);
  const room = await table(app.origin);
  const a = await connect(app.origin, room, "A");
  const { deal } = a.room;
  await a.command({ type: "forfeit" });
  a.close();
  await once(a, "close");
  const db = await app.storage(room.code);
  await db.exec("UPDATE current SET data=json_set(data, '$.expires', 0, '$.metrics.game.connection.online', json('[]'))");
  await app.mf.dispose();
  await app.boot();
  const { origin } = app;
  assert.equal((await fetch(origin + "/api/rooms" + room.query)).status, 404);
  assert.equal((await fetch(origin + room.claim, { method: "POST", headers: { origin } })).status, 404);
  const url = origin + "/api/replay" + room.query + "&deal=" + deal;
  assert.equal((await fetch(url)).status, 403);
  const reply = await fetch(url, { headers: { cookie: room.cookie.A } });
  assert.equal(reply.status, 200);
  assert.equal((await reply.json()).endReason, "forfeit");
});

test("rate limits reject a burst at the Worker without locking another address out", async t => {
  const { mf } = await start(t);
  const lookup = ip => mf.dispatchFetch("https://test.invalid/api/rooms?code=123", {
    headers: { "cf-connecting-ip": ip }
  });
  let status;
  for (let i = 0; i < 125 && status !== 429; i++) {
    status = (await lookup("192.0.2.1")).status;
  }
  assert.equal(status, 429);
  assert.equal((await lookup("192.0.2.2")).status, 404);
});
