import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./worker/index.mjs" with { type: "cf-worker" };

// One Worker. Only the production release supplies the database ID.
const id = process.env.HANABI_D1_ID || "00000000-0000-4000-b000-000000000001";

export default defineConfig({
  worker: {
    name: "bar-hanabi",
    compatibilityDate: "2026-12-17",
    entrypoint,
    workersDev: false,
    previewUrls: false,
    // The custom domain is managed in Cloudflare, outside code deployments.
    triggers: [triggers.scheduled({ schedule: "17 4 * * *" })],
    assets: { htmlHandling: "none", runWorkerFirst: ["/", "/index.html", "/join", "/join/*", "/api/*", "/events"] },
    exports: { HanabiRoom: exports.durableObject({ storage: "sqlite" }) },
    env: {
      ASSETS: bindings.assets(),
      REPORTS: bindings.d1({ id }),
      PUBLIC_ORIGIN: bindings.text("https://hanabi.andrewfinke.com"),
      LIMIT: bindings.rateLimit({ namespace: "46051", simple: { limit: 60, period: 60 } })
    },
    observability: {
      enabled: true, redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 }
    }
  }
});
