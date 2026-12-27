export const privateHeaders = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff"
};
export function json(data, status = 200, extra = {}) {
  return Response.json(data, { status, headers: { ...privateHeaders, ...extra } });
}
export function failure(status, error) { return json({ error }, status); }

export function local(request, env) {
  return env.STAGE !== "live" && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(request.url).hostname);
}

function cookieKey(request, env, code) {
  return (local(request, env) ? "" : "__Host-") + "hanabi-" + code;
}

export function seatCookie(request, env, code, token) {
  const key = cookieKey(request, env, code);
  return { "set-cookie": key + "=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800" +
    (local(request, env) ? "" : "; Secure") };
}

export function authenticatedSeat(request, env, code, keys) {
  const prefix = cookieKey(request, env, code) + "=";
  const value = request.headers.get("cookie")?.split(/;\s*/).find(s => s.startsWith(prefix))?.slice(prefix.length);
  if (!value || value.length !== 36) return null;
  const encoder = new TextEncoder();
  const input = encoder.encode(value);
  if (input.length !== 36) return null;
  return ["A", "B"].find(s => keys[s] && crypto.subtle.timingSafeEqual(input, encoder.encode(keys[s]))) || null;
}
