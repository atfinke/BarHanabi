import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function runtime(resourcePersistencePath, options = {}) {
  const root = resolve(".cloudflare/output/v1/workers/default");
  const config = JSON.parse(readFileSync(root + "/worker.config.json"));
  if (options.checkLive) {
    if (config.name !== "bar-hanabi" || config.env.REPORTS.id !== "00000000-0000-4000-b000-000000000001" ||
        config.env.STAGE.value !== "live" || config.workersDev ||
        config.previewUrls || config.domains?.length || config.env.PUBLIC_ORIGIN.value !== "https://hanabi.andrewfinke.com") {
      throw new Error("Expected the live configuration with a dummy database");
    }
  } else if (config.name !== "bar-hanabi-preview") throw new Error("Build the isolated preview first");
  const mainModule = config.manifest.mainModule;
  config.manifest = { mainModule, modules: {
    [mainModule]: { type: "esm", contents: readFileSync(root + "/bundle/" + mainModule, "utf8") }
  } };
  Object.assign(config.assets, { directory: root + "/assets", hasUserWorker: true });
  if (options.unlimited) delete config.env.LIMIT;
  return new Miniflare({ workers: [{ config }], resourcePersistencePath, cf: false, logRequests: false,
    unsafeInspectDurableObjects: options.inspect !== false, enableDevRegistry: false, host: "127.0.0.1", port: options.port || 0 });
}

export async function migrate(mf) {
  const db = await mf.getD1Database("REPORTS");
  const sql = readFileSync("migrations/0001_reports.sql", "utf8").replace(/^--.*$/gm, "");
  await db.batch(sql.split(";").map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  return db;
}
