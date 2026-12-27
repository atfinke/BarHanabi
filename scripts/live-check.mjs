// Run the final production build locally against a reserved test hostname.
// The fixture requires a dummy database ID. Nothing contacts the live service.
import assert from "node:assert/strict";
import { runtime, migrate } from "../test-support/runtime.mjs";

const mf = runtime(undefined, { checkLive: true, inspect: false });
try {
  await mf.ready;
  await migrate(mf);
  const origin = "https://edge-test.invalid";
  const read = (path, options = {}) => mf.dispatchFetch(origin + path, options);
  const home = await read("/");
  assert.equal(home.status, 200);
  assert.equal(home.headers.get("x-robots-tag"), null);
  assert.ok((await home.text()).includes('rel="canonical" href="https://hanabi.andrewfinke.com/"'));
  assert.ok((await (await read("/robots.txt")).text()).includes("Sitemap: https://hanabi.andrewfinke.com/"));
  const create = await read("/api/rooms", {
    method: "POST", headers: { origin, "Content-Type": "application/json" }, body: "{}"
  });
  assert.equal(create.status, 201);
  const { code, roomId } = await create.json();
  const issued = create.headers.get("set-cookie");
  for (const part of ["__Host-hanabi-", "HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) {
    assert.ok(issued.includes(part));
  }
  const cookie = issued.split(";")[0];
  const response = await read("/events?code=" + code + "&roomId=" + roomId + "&debug=B&seat=B", {
    headers: { origin, cookie, Upgrade: "websocket" }
  });
  assert.equal(response.status, 101);
  const socket = response.webSocket;
  const first = new Promise(resolve => {
    socket.addEventListener("message", event => resolve(JSON.parse(event.data)), { once: true });
  });
  socket.accept();
  const { room } = await first;
  assert.equal(room.players[0].hand[0].rank, undefined);
  assert.ok(room.players[1].hand[0].rank);
  socket.close();
  console.log("Verified metadata, secure cookies, hidden cards and debug isolation in local workerd.");
} finally {
  await mf.dispose();
}
