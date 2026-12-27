import { DurableObject } from "cloudflare:workers";
import engine from "../server.js";
import analytics from "../analytics.js";
import { arrival, authenticatedSeat, failure, json, privateHeaders, seatCookie } from "./http.mjs";
import { pack, unpack } from "./checkpoints.mjs";
import { project, flush } from "./reporting.mjs";

const DAY = 86400000;
const TURNS = new Set(["play", "discard", "give-clue", "forfeit"]);
const idPattern = /^[a-z0-9-]{8,64}$/i;
const isOpen = socket => socket.readyState === WebSocket.OPEN;

function send(socket, packet) {
  if (!isOpen(socket)) return;
  try { socket.send(JSON.stringify(packet)); }
  catch { socket.close(1011, "Reconnect"); }
}

function counters(state, reset = false) {
  const stats = analytics.createMetrics(new Map());
  if (state) stats.restore(state.room, state.metrics, !reset);
  return stats;
}

function newDeal(room, previous) {
  const stats = counters(previous, true);
  stats.begin(room, previous?.room);
  const metrics = stats.snapshot(room);
  metrics.counts.arrivals = {};
  for (const [seat, entry] of Object.entries(previous?.metrics.counts.arrivals || {})) {
    // Keep the browser through a rematch. A referral counts on its first turn only.
    metrics.counts.arrivals[seat] = { profile: entry.profile, source: entry.day ? null : entry.source };
  }
  return {
    room, metrics, keys: previous?.keys || { A: crypto.randomUUID() },
    revision: 0, lastLayout: null, expires: Date.now() + DAY
  };
}

// Each live code has one owner. A fresh generation never inherits old keys or players.
// Synchronous SQL transactions cover each command. No D1/network await between read and commit.
export class HanabiRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS current (slot INTEGER PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS history (
        deal TEXT, seq INTEGER, event TEXT NOT NULL, PRIMARY KEY(deal,seq)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS archives (deal TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY, seat TEXT NOT NULL, error TEXT, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS receipt_deadline ON receipts(expires);
      CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, revision INTEGER, payload TEXT, due INTEGER, attempt INTEGER);
    `);
    const saved = this.sql.exec("SELECT data FROM current WHERE slot=1").toArray()[0];
    this.state = saved ? JSON.parse(saved.data) : null;
    this.wakeAt = 0;
    // A runtime restart can drop TCP connections without a close callback.
    // A hibernation wake retains the sockets and must not count as a rejoin.
    if (this.state) {
      const online = new Set(this.sockets().map(ws => ws.deserializeAttachment()?.seat));
      for (const seat of this.state.metrics.game.connection.online) {
        if (!online.has(seat)) this.presence(seat, false);
      }
    }
  }

  schedule(time) {
    if (this.wakeAt && this.wakeAt <= time) return;
    this.wakeAt = time;
    // The storage output gate also covers alarm writes.
    this.ctx.waitUntil(this.ctx.storage.setAlarm(time));
  }

  async alarm() {
    this.wakeAt = 0;
    this.expire();
    const now = Date.now();
    for (const { deal } of this.sql.exec("SELECT deal FROM archives WHERE expires<=? LIMIT 16", now).toArray()) {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM history WHERE deal=?", deal);
        this.sql.exec("DELETE FROM archives WHERE deal=?", deal);
      });
    }
    this.sql.exec("DELETE FROM receipts WHERE expires<=?", now);
    await flush(this.sql, this.env.REPORTS);
    const { due } = this.sql.exec(`SELECT min(t) AS due FROM (
      SELECT min(due) AS t FROM outbox UNION ALL SELECT min(expires) FROM archives
      UNION ALL SELECT min(expires) FROM receipts)`).one();
    const times = [due, this.state?.expires].filter(Number.isFinite);
    if (times.length) this.schedule(Math.max(Date.now() + 1000, Math.min(...times)));
  }

  expire() {
    if (!this.state || this.state.expires > Date.now()) return;
    if (this.sockets().length) {
      const next = structuredClone(this.state);
      next.expires = Date.now() + DAY;
      this.save(next, false);
      return;
    }
    const old = structuredClone(this.state);
    this.ctx.storage.transactionSync(() => {
      this.archive(old);
      this.sql.exec("DELETE FROM current");
    });
    this.state = null;
    this.schedule(Date.now() + 5000);
  }

  archive(state) {
    const ended = state.room.status === "ended";
    project(this.sql, state, ended ? "ended" : "retired");
    this.sql.exec("INSERT INTO archives VALUES (?,?,?)",
      state.metrics.game.id, JSON.stringify(state), Date.now() + 7 * DAY);
  }

  // History is append-only except for adjacent layout checkpoints by one seat.
  // Keep the hot snapshot independent of the size of a replay.
  save(next, report, receipt) {
    const room = next.room;
    const deal = next.metrics.game.id;
    this.ctx.storage.transactionSync(() => {
      if (this.state && deal !== this.state.metrics.game.id) this.archive(structuredClone(this.state));
      if (receipt) this.sql.exec("INSERT INTO receipts VALUES(?,?,?,?)",
        receipt.id, receipt.seat, receipt.error || null, Date.now() + DAY);
      for (const event of [...room.actionEvents, ...room.layoutEvents]) {
        if (event.type === "layout" && next.lastLayout?.seat === event.seat) {
          this.sql.exec("DELETE FROM history WHERE deal=? AND seq=?", deal, next.lastLayout.seq);
        }
        next.lastLayout = event.type === "layout" ? { seat: event.seat, seq: event.seq } : null;
        if (event.result?.type === "firework" && event.result.rank === 5) {
          (room.completedSuits ??= []).push(event.result.color);
        }
        this.sql.exec("INSERT INTO history VALUES(?,?,?)", deal, event.seq, pack(event));
      }
      room.actionEvents = [];
      room.layoutEvents = [];
      if (report) project(this.sql, next);
      this.sql.exec("INSERT OR REPLACE INTO current VALUES (1,?)", JSON.stringify(next));
    });
    this.state = next;
    // Never postpone a queued flush after hibernation.
    if (report) this.schedule(Date.now() + 5000);
  }

  create(code, settings, creator) {
    this.expire();
    if (this.state) return null;
    const next = newDeal(engine.makeRoom(code, settings));
    if (creator) next.metrics.counts.arrivals.A = creator;
    this.save(next, true);
    return json({ code, roomId: next.room.roomId }, 201, seatCookie(code, next.keys.A));
  }

  fetch(request) {
    this.expire();
    const { pathname, searchParams: params } = new URL(request.url);
    const state = this.state;
    const id = params.get("deal");
    if (id && id !== state?.metrics.game.id && pathname.startsWith("/api/replay")) {
      const archived = this.sql.exec("SELECT data FROM archives WHERE deal=? AND expires>?", id, Date.now()).toArray()[0];
      if (!archived) return failure(404, "Replay expired.");
      return this.replay(request, JSON.parse(archived.data), true);
    }
    if (!state) return failure(404, "Room not found.");
    const { code, roomId, inviteTag, status } = state.room;
    const seat = authenticatedSeat(request, code, state.keys);
    if (pathname === "/api/rooms") return json({ code, roomId, inviteTag, status, seat });
    if (params.get("roomId") !== roomId) return failure(409, "Game expired.");
    if (pathname === "/api/claim") {
      if (params.get("tag") !== inviteTag) return failure(409, "Game expired.");
      if (seat) return json({ seat }, 200, seatCookie(code, state.keys[seat]));
      if (state.keys.B) return failure(409, "Both seats are taken.");
      const next = structuredClone(state);
      next.keys.B = crypto.randomUUID();
      if (next.metrics.counts.arrivals) next.metrics.counts.arrivals.B = arrival(request);
      this.save(next, false);
      return json({ seat: "B" }, 200, seatCookie(code, next.keys.B));
    }
    if (!seat) return failure(403, "Seat unavailable.");
    if (pathname === "/events") return this.connect(seat);
    return this.replay(request, state, false);
  }

  replay(request, state, archived) {
    const { pathname, searchParams } = new URL(request.url);
    const { room, metrics } = state;
    if (searchParams.get("roomId") !== room.roomId || !authenticatedSeat(request, room.code, state.keys)) {
      return failure(403, "Seat unavailable.");
    }
    if (room.status !== "ended") return failure(409, "Replay is available after the game ends.");
    const csv = pathname === "/api/replay.csv";
    const view = pathname === "/api/replay-view";
    if ((csv || view) && !metrics.game[csv ? "exported" : "replayed"]) {
      const next = structuredClone(state);
      const stats = counters(next);
      stats.replay(next.room, csv);
      next.metrics = stats.snapshot(next.room);
      if (!archived) this.save(next, true);
      else {
        this.ctx.storage.transactionSync(() => {
          project(this.sql, next);
          this.sql.exec("UPDATE archives SET data=? WHERE deal=?", JSON.stringify(next), metrics.game.id);
        });
        this.schedule(Date.now() + 5000);
      }
    }
    if (view) return new Response(null, { status: 204, headers: privateHeaders });
    const full = { ...room, actionEvents: [], layoutEvents: [] };
    let previous;
    for (const row of this.sql.exec("SELECT event FROM history WHERE deal=? ORDER BY seq", metrics.game.id)) {
      const event = unpack(row.event, previous);
      previous = event;
      (event.type === "layout" ? full.layoutEvents : full.actionEvents).push(event);
    }
    if (!csv) return json(engine.replayState(full));
    return new Response(engine.replayCsv(full), { headers: {
      ...privateHeaders, "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="bar-hanabi-' + room.code + '-replay.csv"'
    } });
  }

  sockets() { return this.ctx.getWebSockets().filter(isOpen); }

  connect(seat) {
    if (this.sockets().length >= 8) return failure(429, "Too many open tabs.");
    const [client, socket] = Object.values(new WebSocketPair());
    const active = this.sockets().some(s => s.deserializeAttachment().seat === seat);
    this.ctx.acceptWebSocket(socket, [seat]);
    socket.serializeAttachment({ seat, number: 0, since: Date.now(), count: 0, commits: 0 });
    if (!active) this.presence(seat, true);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  presence(seat, online) {
    const next = structuredClone(this.state);
    const stats = counters(next);
    if (online) stats.connected(next.room, seat);
    else stats.disconnected(next.room, seat);
    next.metrics = stats.snapshot(next.room);
    next.expires = Date.now() + DAY;
    this.save(next, true);
  }

  disconnect(socket) {
    const data = socket.deserializeAttachment();
    if (!data || data.closed || !this.state) return;
    socket.serializeAttachment({ ...data, closed: true, moves: null, preview: null });
    if (!this.sockets().some(s => s !== socket && s.deserializeAttachment().seat === data.seat)) {
      this.presence(data.seat, false);
    }
    this.broadcast();
  }
  webSocketClose(socket, code) {
    this.disconnect(socket);
    if (code !== 1006 && socket.readyState !== WebSocket.CLOSED) socket.close();
  }
  webSocketError(socket) {
    this.disconnect(socket);
    if (isOpen(socket)) socket.close(1011, "Reconnect");
  }

  broadcast(actor, id, error) {
    const sessions = this.sockets().map(ws => [ws, ws.deserializeAttachment()]).filter(([, s]) => !s.closed);
    const presence = { A: false, B: false };
    const room = this.state.room;
    let draft = null;
    for (const [, session] of sessions) {
      presence[session.seat] = true;
      if (session.turn === room.turnId && session.preview?.number > (draft?.number || 0)) draft = session.preview;
    }
    for (const [socket, data] of sessions) {
      const view = engine.publicState(room, data.seat, presence);
      view.deal = this.state.metrics.game.id;
      if (draft) {
        view.previewNumber = draft.number;
        view.cluePreview = draft.selection;
      }
      for (const [, session] of sessions) {
        if (session.turn !== room.turnId || !session.moves || session.seat === data.seat) continue;
        const player = view.players.find(p => p.seat === session.seat);
        player.hand = player.hand.map(card => {
          const move = session.moves.find(m => m.cardId === card.id);
          return move ? { ...card, layout: move.layout } : card;
        });
      }
      send(socket, { type: "state", room: view, ...(socket === actor ? { id, error } : {}) });
    }
  }

  webSocketMessage(socket, message) {
    try {
      this.receive(socket, message);
    } catch {
      // An unexpected storage failure has no known outcome on the client.
      // Reopen from durable state and retry with the original command ID.
      console.error({ event: "command_unavailable" });
      if (isOpen(socket)) socket.close(1011, "Reconnect");
    }
  }

  receive(socket, message) {
    if (typeof message !== "string" || message.length > 4096) return socket.close(1009, "Message too large");
    let packet;
    try { packet = JSON.parse(message); } catch { return socket.close(1007, "Invalid message"); }
    if (!packet || typeof packet.type !== "string") return socket.close(1007, "Invalid message");
    const data = socket.deserializeAttachment();
    if (!this.state || !data || data.closed) return socket.close(1008, "Expired");
    const now = Date.now();
    const transient = packet.type === "motion" || packet.type === "clue-selection";
    if (now - data.since >= 10000) Object.assign(data, { since: now, count: 0, commits: 0 });
    if (++data.count > 400 || (!transient && ++data.commits > 60)) return socket.close(1008, "Slow down");
    socket.serializeAttachment(data);
    const { seat } = data;
    const { room } = this.state;
    const stale = packet.deal !== this.state.metrics.game.id || packet.turnId !== room.turnId;
    if (transient && (stale || room.status !== "playing")) return;
    if (data.turn !== room.turnId) {
      data.moves = null;
      data.preview = null;
    }
    if (packet.type === "clue-selection") {
      if (seat !== room.turnSeat || !Number.isSafeInteger(packet.previewNumber)) return;
      const draft = { ...room };
      for (const other of this.sockets()) {
        const saved = other.deserializeAttachment();
        if (saved.turn === room.turnId && saved.preview?.number >= packet.previewNumber) return;
      }
      try { engine.handleAction(draft, { ...packet, viewerSeat: seat }); } catch { return; }
      data.turn = room.turnId;
      data.preview = { selection: draft.cluePreview, number: draft.previewNumber };
      socket.serializeAttachment(data);
      this.broadcast();
      return;
    }
    const layout = packet.type === "layout-checkpoint";
    if (!transient) {
      if (!idPattern.test(String(packet.id)) || typeof packet.id !== "string") return socket.close(1008, "Missing ID");
      const duplicate = this.sql.exec("SELECT seat,error FROM receipts WHERE id=?", packet.id).toArray()[0];
      if (duplicate) return this.broadcast(socket, packet.id, duplicate.seat === seat ? duplicate.error : "Invalid command.");
      if (stale) return this.broadcast(socket, packet.id, "The turn has changed.");
    }
    let next;
    try {
      if (layout || packet.type === "motion") {
        const { number, moves } = packet;
        if (room.status !== "playing" || !Number.isSafeInteger(number) || number <= data.number ||
            !Array.isArray(moves) || !moves.length || moves.length > 5) throw new Error("Invalid layout.");
        data.number = number;
        data.turn = room.turnId;
        // Validate against a copy of just the five cards for intermediate transforms.
        const player = room.players.find(player => player.seat === seat);
        const draft = { ...room, players: [structuredClone(player)] };
        const transforms = moves.map(({ cardId, x, y, rotation }) => {
          engine.handleAction(draft, { type: "move-card", viewerSeat: seat, cardId, x, y, rotation });
          return { cardId, layout: draft.players[0].hand.find(c => c.id === cardId).layout };
        });
        data.moves = layout ? null : transforms;
        socket.serializeAttachment(data);
        if (!layout) {
          for (const other of this.sockets()) {
            if (other.deserializeAttachment().seat !== seat) {
              send(other, { type: "motion", moves: transforms, seat, turnId: room.turnId });
            }
          }
          return;
        }
        next = structuredClone(this.state);
        next.room.players.find(p => p.seat === seat).hand = draft.players[0].hand;
        engine.handleAction(next.room, { type: "layout-checkpoint", viewerSeat: seat });
      } else if (packet.type === "reset") {
        next = newDeal(engine.handleAction(room, { type: "reset" }), this.state);
      } else if (TURNS.has(packet.type)) {
        next = structuredClone(this.state);
        const stats = counters(next);
        engine.handleAction(next.room, { ...packet, viewerSeat: seat });
        if (next.room.status === "ended") next.room.turnId = crypto.randomUUID();
        stats.accepted(next.room);
        next.metrics = stats.snapshot(next.room);
      } else return this.broadcast(socket, packet.id, "Unknown action.");
    } catch (error) {
      if (transient) return;
      if (layout) {
        data.moves = null;
        socket.serializeAttachment(data);
      }
      const reason = error instanceof TypeError ? "Invalid command." : error.message;
      if (TURNS.has(packet.type)) {
        const rejected = structuredClone(this.state);
        rejected.metrics.counts.rejectedMoves++;
        this.save(rejected, true, { id: packet.id, seat, error: reason });
      }
      return this.broadcast(socket, packet.id, reason);
    }
    if (layout) {
      // A release supersedes any older ephemeral pose from another tab.
      for (const other of this.sockets()) {
        const peer = other.deserializeAttachment();
        if (peer.seat === seat && peer.moves) other.serializeAttachment({ ...peer, moves: null });
      }
    }
    next.expires = now + DAY;
    this.save(next, !layout, { id: packet.id, seat });
    this.broadcast(socket, packet.id);
  }
}
