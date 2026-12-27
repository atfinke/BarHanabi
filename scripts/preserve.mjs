// One-off, read-only inventory of owner-specified Render exports. Never scan room codes.
// The resulting directory contains hidden cards. No source files or network identifiers
// are uploaded, and no historical snapshot is added to live counters.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, chmod, realpath } from "node:fs/promises";
import { resolve, dirname, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const { values: { out, logs, csv: includeCSV, game = [] } } = parseArgs({ options: {
  out: { type: "string" }, csv: { type: "boolean" }, logs: { type: "string" }, game: { type: "string", multiple: true }
} });
if (!out || (!logs && !game.length)) throw new Error("Use --out <new private folder> with --logs <copy> and/or --game 123/0123456789ab");
const root = await realpath(fileURLToPath(new URL("../", import.meta.url)));
const dest = resolve(await realpath(dirname(resolve(out))), resolve(out).split(sep).at(-1));
if (dest === root || dest.startsWith(root + sep)) throw new Error("Use a location outside the project.");
process.umask(0o077);
await mkdir(dest, { mode: 0o700 });
await chmod(dest, 0o700);
const files = {};
const summary = { exports: 0, journalEvents: 0, duplicates: 0, missingStarts: 0, unfinished: 0, windows: 0 };
async function save(file, data) {
  const digest = value => createHash("sha256").update(value).digest("hex");
  await writeFile(resolve(dest, file), data, { flag: "wx", mode: 0o600 });
  files[file] = digest(data);
  if (digest(await readFile(resolve(dest, file))) !== files[file]) throw new Error("Backup verification failed");
}
if (logs) {
  const events = new Map();
  const starts = new Set(), ends = new Set(), deals = new Set();
  for (const name of ["games.previous.jsonl", "games.jsonl", "hanabi-metrics.json"]) {
    const bytes = await readFile(resolve(logs, name)).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!bytes) continue;
    await save(name, bytes);
    if (name.endsWith(".json")) {
      const window = JSON.parse(bytes);
      if (window.schema !== 1 || !(window.asOf >= window.since)) throw new Error("Invalid metrics window");
      summary.windows++;
      continue;
    }
    for (const line of bytes.toString().split("\n").filter(Boolean)) {
      let record;
      try { record = JSON.parse(line); } catch { throw new Error("Invalid journal line. Preserve the original and investigate."); }
      const { gameId, seq, type } = record;
      if (typeof gameId !== "string" || !Number.isSafeInteger(seq) || !Array.isArray(record.players)) throw new Error("Invalid event");
      const key = gameId + "/" + seq;
      if (events.has(key)) {
        if (events.get(key) !== line) throw new Error("Conflicting event sequence");
        summary.duplicates++;
      }
      events.set(key, line);
      deals.add(gameId);
      if (type === "start") starts.add(gameId);
      if (type === "end-game") ends.add(gameId);
    }
  }
  if (!Object.keys(files).length) throw new Error("No Render records found");
  summary.journalEvents = events.size;
  summary.missingStarts = deals.size - starts.size;
  summary.unfinished = deals.size - ends.size;
}
async function source(path) {
  const response = await fetch("https://bar-hanabi.onrender.com" + path, {
    redirect: "error", signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Render record unavailable. Stop and reconcile.");
  return response;
}
for (const [index, ref] of game.entries()) {
  if (!/^\d{3}\/[0-9a-f]{12}$/.test(ref)) throw new Error("Use a known game code and invitation generation.");
  const [code, tag] = ref.split("/");
  const info = async () => (await source("/api/rooms?code=" + code)).json();
  const before = await info();
  if (before.inviteTag !== tag || before.status !== "ended") throw new Error("Game expired or still in use.");
  const body = await (await source("/api/replay?code=" + code)).text();
  const replay = JSON.parse(body);
  // Legacy CSV fetches mark a deal exported in Render's analytics. Explicit opt-in only.
  const csv = includeCSV ? await (await source("/api/replay.csv?code=" + code)).text() : null;
  const after = await info();
  const check = await (await source("/api/replay?code=" + code)).json();
  if (!replay.endedAt || replay.code !== code || (includeCSV && !csv.includes("end-game")) ||
      before.roomId !== after.roomId || replay.endedAt !== check.endedAt) throw new Error("Game changed during capture.");
  await save("replay-" + index + ".json", body);
  if (includeCSV) await save("replay-" + index + ".csv", csv);
  summary.exports++;
}
await save("manifest.json", JSON.stringify({ captured: new Date().toISOString(), summary, files }, null, 2));
console.log(summary);
