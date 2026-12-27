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

// Optional, untrusted attribution. Neither field confers access to anything.
const portfolioSources = new Set(["github", "google", "linkedin", "hackernews", "other", "unknown"]);
export function arrival(request) {
  const source = request.headers.get("x-portfolio-source");
  const profile = request.headers.get("x-hanabi-profile");
  return {
    source: portfolioSources.has(source) ? source : null,
    profile: /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(profile) ? profile : null
  };
}

function cookieKey(code) {
  return "__Host-hanabi-" + code;
}

export function seatCookie(code, token) {
  return { "set-cookie": cookieKey(code) + "=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800; Secure" };
}

export function authenticatedSeat(request, code, keys) {
  const prefix = cookieKey(code) + "=";
  const value = request.headers.get("cookie")?.split(/;\s*/).find(s => s.startsWith(prefix))?.slice(prefix.length);
  if (!value || value.length !== 36) return null;
  const encoder = new TextEncoder();
  const input = encoder.encode(value);
  if (input.length !== 36) return null;
  return ["A", "B"].find(s => keys[s] && crypto.subtle.timingSafeEqual(input, encoder.encode(keys[s]))) || null;
}
