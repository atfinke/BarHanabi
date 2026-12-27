# Bar Hanabi

A cooperative two-phone table, built with Codex. The Cloudflare migration lives on a separate branch. Render remains live until the coordinated switch.

## Local development

Use Node 24 and `npm ci`. Run `npm start` to build and serve the Worker at `http://127.0.0.1:8787` with local SQLite and D1 under `.local/`. Restart after editing. Open a second browser profile for the other player.

| Command | Coverage |
| --- | --- |
| `npm test` | Build, rules, UI, real Worker HTTP and socket requests, storage failure, cold restart, D1 retries and exports |
| `npm run test:phones` | Two mobile browser contexts, motion, quiet intervals, reconnect, replay and rematch |
| `NETWORK_MS=65 QUIET_MS=1000 npm run test:phones` | Delayed frames and a lost discard acknowledgement |
| `npm run test:load -- 12` | Parallel local games, retry burst, CSV and reconnect |
| `npx cf deploy --prebuilt --dry-run` | Inspect the last build without uploading |

Browser tests use system Chromium, `CHROMIUM_PATH` or a browser installed with `npx playwright install chromium`. Build with `npm test` before running stand-alone scripts.

[Migration and launch](docs/cloudflare.md) · [Game records](docs/metrics.md) · [Links and discovery](docs/hosting-and-discovery.md) · [Replay CSV](docs/replay-csv.md)
