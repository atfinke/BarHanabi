import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";

export async function table(origin, settings = {}) {
  const headers = { origin, "content-type": "application/json" };
  const created = await fetch(origin + "/api/rooms", { method: "POST", headers, body: JSON.stringify(settings) });
  assert.equal(created.status, 201);
  const { code, roomId } = await created.json();
  const cookie = { A: created.headers.get("set-cookie").split(";")[0] };
  const query = "?code=" + code + "&roomId=" + roomId;
  const { inviteTag } = await (await fetch(origin + "/api/rooms" + query)).json();
  const claim = "/api/claim" + query + "&tag=" + inviteTag;
  const join = await fetch(origin + claim, { method: "POST", headers });
  assert.equal(join.status, 200);
  cookie.B = join.headers.get("set-cookie").split(";")[0];
  return { code, roomId, inviteTag, cookie, query, claim };
}

export async function connect(origin, room, seat, extra = "") {
  const ws = new WebSocket(origin.replace(/^http/, "ws") + "/events" + room.query + extra,
    { origin, headers: { cookie: room.cookie[seat] } });
  const packets = [];
  ws.on("message", message => {
    const packet = JSON.parse(message);
    packets.push(packet);
    if (packet.room) ws.room = packet.room;
  });
  ws.on("error", () => {});
  ws.next = async (condition = () => true) => {
    const signal = AbortSignal.timeout(5000);
    for (;;) {
      const packet = packets.shift();
      if (packet) {
        if (condition(packet)) return packet;
      } else await once(ws, "message", { signal });
    }
  };
  ws.command = async params => {
    const { turnId, deal } = ws.room;
    const body = { id: crypto.randomUUID(), deal, turnId, ...params };
    ws.send(JSON.stringify(body));
    return ws.next(packet => packet.id === body.id);
  };
  ws.packets = packets;
  await ws.next(p => p.room);
  return ws;
}
