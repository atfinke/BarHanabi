const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const { renderPage, discoveryFile } = require("../site").siteFor(process.env.HANABI_PUBLIC_ORIGIN || "https://bar-hanabi.onrender.com");

const PORT = process.env.PORT || 3000;
const DEBUG_ACTIONS_ENABLED = process.env.BAR_HANABI_DEBUG_ACTIONS === "1";
const PUBLIC_DIR = path.join(__dirname, "../public");
// Test-only transport for the pre-migration HTTP fixtures. Never bundled or served by the Worker.
const { makeRoom, replayState, replayCsv, publicState: view, handleAction: reduce, handleDebugPlayValid: debug } = require("../server");
const normalizeSeat = (seat) => String(seat || "").toUpperCase();
const rooms = new Map();
const subscribers = new Map();
const metrics = require("../analytics").createMetrics(rooms, () => {});
function publicState(room, seat) { return view(room, seat, connectedSeatPresence(room.code)); }
function handleAction(room, action) {
  const next = reduce(room, action);
  if (next !== room) {
    rooms.set(room.code, next);
    metrics.begin(next, room);
  }
  broadcast(room.code);
  return next;
}
function handleDebugPlayValid(room, action) {
  const next = debug(room, action);
  broadcast(room.code);
  return next;
}

function createRoomCode() {
  // Pick uniformly from the remaining codes, even when only one is free.
  const capacity = 1000;
  if (rooms.size >= capacity) return null;
  let offset = crypto.randomInt(capacity - rooms.size);
  for (let i = 0; i < capacity; i++) {
    const code = String(i).padStart(3, "0");
    if (!rooms.has(code) && offset-- === 0) return code;
  }
  return null;
}

function connectedSeatPresence(roomCode) {
  const roomSubscribers = subscribers.get(roomCode);
  const presence = { A: false, B: false };
  if (!roomSubscribers) return presence;

  for (const subscriber of roomSubscribers) {
    if (subscriber.viewerSeat === "A" || subscriber.viewerSeat === "B") {
      presence[subscriber.viewerSeat] = true;
    }
  }
  return presence;
}

function subscribe(roomCode, viewerSeat, response) {
  if (!subscribers.has(roomCode)) {
    subscribers.set(roomCode, new Set());
  }

  const subscriber = { viewerSeat, response };
  subscribers.get(roomCode).add(subscriber);
  if (viewerSeat === "A" || viewerSeat === "B") metrics.connected(rooms.get(roomCode), viewerSeat);
  broadcast(roomCode);
  const heartbeat = setInterval(() => {
    response.write(": heartbeat\n\n");
  }, 25000);
  response.on("close", () => {
    clearInterval(heartbeat);
    const roomSubscribers = subscribers.get(roomCode);
    if (!roomSubscribers) return;
    roomSubscribers.delete(subscriber);
    if ((viewerSeat === "A" || viewerSeat === "B") && !connectedSeatPresence(roomCode)[viewerSeat]) {
      metrics.disconnected(rooms.get(roomCode), viewerSeat);
    }
    if (roomSubscribers.size === 0) {
      subscribers.delete(roomCode);
      return;
    }
    broadcast(roomCode);
  });
}

function broadcast(roomCode) {
  const room = rooms.get(roomCode);
  const roomSubscribers = subscribers.get(roomCode);
  if (!room || !roomSubscribers) return;

  for (const subscriber of roomSubscribers) {
    const payload = `event: state\ndata: ${JSON.stringify(publicState(room, subscriber.viewerSeat))}\n\n`;
    subscriber.response.write(payload);
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendCsv(response, filename, text) {
  response.writeHead(200, {
    "content-type": "text/csv; charset=utf-8",
    "cache-control": "no-store",
    "content-disposition": `attachment; filename="${filename}"`
  });
  response.end(text);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 16_384) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });
    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });
    request.on("error", reject);
  });
}

function serveStatic(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const discovery = discoveryFile(url.pathname);
  if (discovery) {
    response.writeHead(200, { "content-type": discovery[0] + "; charset=utf-8" });
    response.end(discovery[1]);
    return;
  }
  const invite = /^\/join(?:\/|$)/.test(url.pathname);
  const requestPath = invite || url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    const extension = path.extname(filePath);
    const contentType = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".png": "image/png",
      ".webp": "image/webp",
      ".woff2": "font/woff2",
      ".mp3": "audio/mpeg",
      ".svg": "image/svg+xml",
      ".webmanifest": "application/manifest+json; charset=utf-8"
    }[extension] || "application/octet-stream";

    const cacheable = extension === ".webp" || extension === ".png";
    if (invite) response.setHeader("Referrer-Policy", "no-referrer");
    response.writeHead(200, {
      "content-type": contentType,
      "cache-control": cacheable ? "public, max-age=86400" : "no-store"
    });
    response.end(extension === ".html" ? renderPage(content.toString(), url.pathname) : content);
  });
}

function isLoopbackRequest(request) {
  const address = request.socket.remoteAddress || "";
  return address === "::1" || address === "127.0.0.1" || address === "::ffff:127.0.0.1";
}

async function router(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (/^\/(api|events|join|replay)(?:\/|$)/.test(url.pathname)) {
    response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  try {
    if (request.method === "POST" && url.pathname === "/api/rooms") {
      const body = await readJson(request);
      const code = createRoomCode();
      if (code === null) {
        sendJson(response, 503, { error: "All game codes are in use." });
        return;
      }
      const room = makeRoom(code, body);
      rooms.set(room.code, room);
      metrics.begin(room);
      sendJson(response, 201, { code: room.code });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/rooms") {
      const code = String(url.searchParams.get("code") || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }
      sendJson(response, 200, { code: room.code, roomId: room.roomId, inviteTag: room.inviteTag, status: room.status });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/replay") {
      const code = String(url.searchParams.get("code") || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }
      if (room.status !== "ended") {
        sendJson(response, 400, { error: "Replay is available after the game ends." });
        return;
      }
      sendJson(response, 200, replayState(room));
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/replay.csv") {
      const code = String(url.searchParams.get("code") || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }
      if (room.status !== "ended") {
        sendJson(response, 400, { error: "Replay is available after the game ends." });
        return;
      }
      metrics.replay(room, true);
      sendCsv(response, `bar-hanabi-${room.code}-replay.csv`, replayCsv(room));
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/replay-view") {
      const { code, endedAt } = await readJson(request);
      const room = rooms.get(code);
      if (room?.status === "ended" && room.endedAt === endedAt) metrics.replay(room);
      response.writeHead(204).end();
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/debug/play-valid") {
      if (!DEBUG_ACTIONS_ENABLED || !isLoopbackRequest(request)) {
        sendJson(response, 404, { error: "Not found." });
        return;
      }
      const body = await readJson(request);
      const code = String(body.code || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }
      const nextRoom = handleDebugPlayValid(room, body);
      sendJson(response, 200, publicState(nextRoom, normalizeSeat(body.viewerSeat || body.seat)));
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/actions") {
      const body = await readJson(request);
      const code = String(body.code || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }
      if (body.roomId && body.roomId !== room.roomId) {
        sendJson(response, 409, { error: "Game expired." });
        return;
      }
      const turn = ["play", "discard", "give-clue", "forfeit"].includes(body.type);
      let nextRoom;
      try {
        nextRoom = handleAction(room, body);
      } catch (error) {
        if (turn) metrics.rejected();
        throw error;
      }
      if (turn) metrics.accepted(nextRoom);
      sendJson(response, 200, publicState(nextRoom, normalizeSeat(body.viewerSeat || body.seat)));
      return;
    }

    if (request.method === "GET" && url.pathname === "/events") {
      const code = String(url.searchParams.get("code") || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(response, 404, { error: "Room not found." });
        return;
      }

      if (url.searchParams.has("roomId") && url.searchParams.get("roomId") !== room.roomId) {
        sendJson(response, 409, { error: "Game expired." });
        return;
      }
      response.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        connection: "keep-alive"
      });
      const viewerSeat = normalizeSeat(url.searchParams.get("seat"));
      response.write("retry: 2000\n\n");
      subscribe(code, viewerSeat, response);
      return;
    }

    if (request.method === "GET" || request.method === "HEAD") {
      if (url.pathname === "/" && request.method === "GET") metrics.lobby();
      serveStatic(request, response);
      return;
    }

    sendJson(response, 405, { error: "Method not allowed." });
  } catch (error) {
    sendJson(response, 400, { error: error.message || "Bad request." });
  }
}

const server = http.createServer(router);

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Bar Hanabi running at http://localhost:${PORT}`);
});
