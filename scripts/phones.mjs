// Exercise the built Worker through two independent mobile browser contexts.
// This checks browser cookie, gesture and reconnect behaviour, not physical iOS.
import { chromium } from "playwright";
import { runtime, migrate } from "../test-support/runtime.mjs";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { existsSync } from "node:fs";

const mf = runtime();
const executablePath = process.env.CHROMIUM_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined);
const browser = await chromium.launch({ executablePath });
const errors = [];
const sent = [];
const lagMs = Number(process.env.NETWORK_MS || 0);
let lostReceipt;
async function phone(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(8500);
  if (lagMs) {
    // Add a fixed delay in each direction while retaining the real Worker and cookies.
    await page.routeWebSocket(/\/events\?/, socket => {
      const server = socket.connectToServer();
      const forward = (target, message) => setTimeout(() => target.send(message), lagMs);
      socket.onMessage(message => {
        sent.push(JSON.parse(message));
        forward(server, message);
      });
      server.onMessage(message => {
        const ack = JSON.parse(message);
        if (!lostReceipt && ack.id && ack.room?.discard.length === 1) {
          lostReceipt = ack.id;
          socket.close();
          server.close();
          return;
        }
        forward(socket, message);
      });
    });
  }
  page.on("pageerror", error => errors.push(error.message));
  if (!lagMs) page.on("websocket", ws => ws.on("framesent", frame => sent.push(JSON.parse(frame.payload))));
  return page;
}

try {
  const origin = (await mf.ready).origin;
  await migrate(mf);
  const a = await phone(375, 667);
  const b = await phone(430, 932);
  await a.goto(origin + "/?via=portfolio&src=github");
  assert.equal(a.url(), origin + "/");
  await a.tap("#createRoomButton");
  await a.waitForFunction(() => state.isOnline && state.mySeat === "A");
  const invite = a.url();
  assert.match(invite, /\/join\/\d{3}\/[\da-f]{12}$/);
  await b.goto(invite);
  await b.locator(".stats-note summary").tap();
  await b.uncheck("#repeatPlay");
  await b.tap("#inviteButton");
  await b.waitForFunction(() => state.isOnline && state.mySeat === "B");
  await a.waitForFunction(() => state.room.presence.B);
  const before = sent.length;
  await sleep(Number(process.env.QUIET_MS || 11000));
  assert.equal(sent.length, before, "idle browsers sent game traffic");
  for (const [actor, peer] of [[a,b],[b,a]]) {
    if (actor === b) await sleep(Number(process.env.QUIET_MS || 11000));
    const hand = actor.locator("#selfHand .table-card").first();
    const rect = await hand.boundingBox();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    await actor.mouse.move(x, y);
    await actor.mouse.down();
    const first = Date.now();
    const mark = sent.length;
    await actor.mouse.move(x + 20, y - 4);
    await peer.waitForFunction(() => Number(document.querySelector("#opponentHand .table-card").dataset.layoutX) > 18.05);
    const elapsed = Date.now() - first;
    const still = sent.length;
    await sleep(120);
    assert.equal(sent.length, still, "a stationary finger sent additional motion");
    await actor.mouse.move(x+100, y, { steps: 24 });
    await actor.mouse.up();
    await actor.waitForFunction(() => !state.activeDrag && state.commands.size === 0);
    const moves = sent.slice(mark);
    assert.equal(moves.at(-1)?.type, "layout-checkpoint");
    assert.equal(moves.filter(m => m.type === "layout-checkpoint").length, 1);
    const final = moves.at(-1).moves[0];
    await peer.waitForFunction(pose => {
      const el = document.querySelector("#opponentHand .table-card");
      return Math.abs(Number(el.dataset.layoutX) - pose.x) < 0.1;
    }, final);
    console.log("Drag", { width: actor.viewportSize().width, firstRemoteMs: elapsed, packets: moves.length });
  }
  await a.tap("#selfDiscardButton");
  await b.waitForFunction(() => state.room.discard.length === 1 && state.room.turnSeat === "B");
  const store = await mf.unsafeGetDurableObjectStorage("bar-hanabi", "HanabiRoom", { name: invite.split("/")[4] });
  const [{ data }] = await store.exec("SELECT data FROM current");
  const { arrivals, trace } = JSON.parse(data).metrics.counts;
  assert.equal(arrivals.A.source, "github");
  assert.ok(arrivals.A.profile);
  assert.deepEqual(arrivals.B, { source: null, profile: null });
  assert.deepEqual(trace.map(t => t.action), ["discard"]);
  if (lagMs) {
    await a.waitForFunction(() => state.isOnline && state.room.discard.length === 1 && state.commands.size === 0);
    assert.ok(lostReceipt);
    assert.equal(sent.filter(packet => packet.id === lostReceipt).length, 2);
    console.log("Recovered after lost acknowledgement with the same command ID.");
  }
  await a.reload();
  await a.waitForFunction(() => state.isOnline && state.mySeat === "A" && state.room.discard.length === 1);
  await b.evaluate(() => state.events.close());
  await b.waitForFunction(() => !state.isOnline);
  await b.waitForFunction(() => state.isOnline && state.room.turnSeat === "B");
  await b.tap("#settingsButton");
  await b.tap("#forfeitButton");
  await b.tap("#confirmAction");
  await a.waitForFunction(() => state.replay.data?.actionEvents.length === 3);
  await a.tap("#viewReplay");
  await a.waitForFunction(() => !resultSheet.open);
  await b.tap("#playAgain");
  await b.tap("#confirmAction");
  await a.waitForFunction(() => state.room.status === "playing" && state.room.turnSeat === "B" && !state.room.discard.length);
  assert.deepEqual(errors, []);
  console.log("Joined, moved, discarded, reloaded, reconnected, replayed and rematched.");
} catch (error) {
  console.error(errors.slice(0,4));
  throw error;
} finally {
  await browser.close();
  await mf.dispose();
}
