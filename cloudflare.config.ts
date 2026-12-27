import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./worker/index.mjs" with { type: "cf-worker" };

// Keep local builds isolated from the live room namespace and reports.
export default defineConfig(({ mode }) => {
  const production = mode === "live";
  const id = production ? process.env.HANABI_D1_ID : undefined;
  if (production && !id) throw new Error("Missing live Hanabi database ID");
  return {
    worker: {
      name: production ? "bar-hanabi" : "bar-hanabi-preview",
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
        REPORTS: bindings.d1({ name: production ? "hanabi-reports" : "hanabi-reports-preview", id }),
        PUBLIC_ORIGIN: bindings.text("https://hanabi.andrewfinke.com"),
        STAGE: bindings.text(production ? "live" : "preview"),
        LIMIT: bindings.rateLimit({ namespace: production ? "46051" : "46052", simple: { limit: 60, period: 60 } })
      },
      observability: {
        enabled: true, redactQueryString: true,
        logs: { enabled: true, invocationLogs: false },
        traces: { enabled: true, headSamplingRate: 0.01 }
      }
    }
  };
});
