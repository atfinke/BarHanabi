const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { spawnSync } = require("node:child_process");

test("Render archive verifies overlapping logs, preserves incomplete windows and flags conflicts", t => {
  const root = fs.mkdtempSync(join(tmpdir(), "hanabi-preserve-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const entry = (seq, type) => JSON.stringify({ gameId: "fixture", seq, type, players: [] });
  const run = out => spawnSync(process.execPath, ["scripts/preserve.mjs", "--out", join(root, out), "--logs", root]);
  fs.writeFileSync(join(root, "games.previous.jsonl"), entry(3, "play"));
  fs.writeFileSync(join(root, "games.jsonl"), entry(3, "play") + "\n" + entry(4, "end-game"));
  assert.equal(run("verified").status, 0);
  const { summary, files } = JSON.parse(fs.readFileSync(join(root, "verified/manifest.json")));
  assert.equal(summary.duplicates, 1);
  assert.equal(summary.missingStarts, 1);
  assert.equal(summary.journalEvents, 2);
  assert.equal(Object.keys(files).length, 2);
  assert.notEqual(run("verified").status, 0);
  fs.writeFileSync(join(root, "games.jsonl"), entry(3, "discard"));
  assert.notEqual(run("conflict").status, 0);
  assert.equal(fs.existsSync(join(root, "conflict/manifest.json")), false);
});
