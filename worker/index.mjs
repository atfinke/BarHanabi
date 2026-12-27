import engine from "../server.js";
import site from "../site.js";
import { failure, privateHeaders } from "./http.mjs";
import { recordLobby, pruneReports } from "./reporting.mjs";
export { HanabiRoom } from "./room.mjs";

const endpoints = new Map([
  ["/api/rooms", "GET"], ["/api/claim", "POST"], ["/api/replay", "GET"],
  ["/api/replay.csv", "GET"], ["/api/replay-view", "POST"], ["/events", "GET"]
]);

async function readSettings(request) {
  if (!request.body || request.headers.get("content-length") === "0") return {};
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > 2048) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  const data = JSON.parse(text + decoder.decode());
  return data && typeof data === "object" && !Array.isArray(data) ? data : null;
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const create = path === "/api/rooms" && request.method === "POST";
  if (endpoints.has(path)) {
    if (!create && request.method !== endpoints.get(path)) return failure(405, "Method not allowed.");
    if ((request.method === "POST" || path === "/events") && request.headers.get("origin") !== url.origin) {
      return failure(403, "Invalid origin.");
    }
    if (path === "/events" && request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return failure(426, "WebSocket required.");
    }
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip && env.LIMIT && !(await env.LIMIT.limit({ key: (create ? "new:" : "room:") + ip })).success) {
      return failure(429, "Too many attempts. Try again shortly.");
    }
    const rooms = ctx.exports.HanabiRoom;
    if (create) {
      const settings = await readSettings(request).catch(() => null);
      if (!settings) return failure(400, "Invalid settings.");
      // Single-owner reservations, with bounded retries rather than a shared allocator.
      const start = engine.randomInt(1000);
      const step = 10 * engine.randomInt(100) + [1,3,7,9][engine.randomInt(4)];
      for (let i = 0; i < 12; i++) {
        const code = String((start + i * step) % 1000).padStart(3, "0");
        const result = await rooms.getByName(code).create(code, settings, url.origin);
        if (result) return result;
      }
      return failure(503, "No game code available. Try again.");
    }
    const code = url.searchParams.get("code");
    if (!/^\d{3}$/.test(code)) return failure(404, "Room not found.");
    return rooms.getByName(code).fetch(request);
  }
  if (path.startsWith("/api/")) return failure(404, "Not found.");
  if (!["GET", "HEAD"].includes(request.method)) return failure(405, "Method not allowed.");
  const { renderPage, discoveryFile } = site.siteFor(env.PUBLIC_ORIGIN);
  const discovery = discoveryFile(path);
  const preview = env.STAGE !== "live";
  if (discovery) {
    const value = preview && path === "/robots.txt" ? "User-agent: *\nDisallow: /\n" : discovery[1];
    return new Response(value, { headers: { "content-type": discovery[0] + "; charset=utf-8" } });
  }
  const invite = /^\/join(?:\/|$)/.test(path);
  if (invite || path === "/" || path === "/index.html") {
    const template = await env.ASSETS.fetch(new URL("/index.html", url).href);
    if (!template.ok) return failure(503, "Unable to load the table.");
    if (path === "/" && request.method === "GET") ctx.waitUntil(recordLobby(env.REPORTS));
    const html = renderPage(await template.text(), path);
    return new Response(request.method === "HEAD" ? null : html, { headers: {
      ...((invite || preview) ? privateHeaders : {}),
      "cache-control": "no-store", "content-type": "text/html; charset=utf-8",
      "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      "x-frame-options": "SAMEORIGIN"
    } });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch {
      console.error({ event: "request_unavailable" });
      return failure(503, "Temporarily unavailable. Try again.");
    }
  },
  async scheduled(_event, env) { await pruneReports(env.REPORTS); }
};
