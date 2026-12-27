// Feed account totals from one UTC day, including the other games and portfolio.
// Missing metrics are never treated as unused capacity. This check has no write access.
import { readFileSync } from "node:fs";

const limits = {
  workerRequests: 100000,
  objectRequests: 100000,
  objectGBSeconds: 13000,
  objectReads: 5000000,
  objectWrites: 100000,
  objectBytes: 5000000000,
  d1Reads: 5000000,
  d1Writes: 100000,
  d1Bytes: 5000000000,
  largestD1Bytes: 500000000
};
const usage = JSON.parse(readFileSync(0, "utf8"));
let incomplete = false;
for (const [field, limit] of Object.entries(limits)) {
  const n = usage[field];
  if (!Number.isFinite(n) || n < 0) {
    console.error("Missing or invalid", field);
    incomplete = true;
    continue;
  }
  const pct = n * 100 / limit;
  const level = pct >= 100 ? "error" : pct >= 80 ? "warning" : "";
  console.log((level ? "::" + level + "::" : "") + field, pct.toFixed(1) + "%", limit - n, "remaining");
  if (level) process.exitCode = 1;
}
if (incomplete) process.exitCode = 2;
