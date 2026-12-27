# Agent Notes

Small two-phone Hanabi table app. Keep changes direct, mobile-first, and easy
to deploy.

## Current Shape

- `worker/index.mjs` handles Worker routing. `worker/room.mjs` owns SQLite state and hibernating sockets.
- `server.js` contains shared game rules, private projections and CSV. `test-support/reference.cjs` is a loopback-only fixture for rule tests.
- `worker/reporting.mjs` delivers aggregate summaries to D1.
- `public/`: dependency-free client.
- `test/`: Node test runner coverage.
- `.deploy/` and `screenshots/`: local-only; never commit their contents.

## Rules For Future Agents

- Do not commit credentials, SSH keys, AWS keys, screenshots, or generated local
  deployment files.
- Do not add client dependencies unless there is a clear reason. The app is
  intentionally dependency-free for quick deploys.
- Preserve the two-phone flow: creator defaults to player A, joiner defaults to
  player B, and both resume via an HttpOnly credential. Never override a seat from a query parameter.
- Keep the production room namespace, D1 binding and seat cookies stable across releases. Use local fixtures for testing.
- Favor fixes that keep the app usable on iPhone-sized screens first.
- Keep controls obvious. Avoid adding text-heavy help panels to the game screen.
- The user may edit this repo concurrently. Re-read target files and diffs
  before patching, keep edits narrow, and never overwrite unrelated local work.
- Treat end-game changes as user-owned unless explicitly asked to work on them.
- Before release run `npm run check`, `npm test` and the mobile and load tests described in README.md.

## Test Discipline

- Tests are not a receipt for every edit. Add a new test only when it protects
  meaningful behavior that could plausibly regress and would matter to a player,
  deploy, or server contract.
- Prefer updating existing behavior tests over adding new tests. For renames,
  copy cleanup, selector cleanup, dead-code removal, or internal wiring changes,
  update existing assertions and use `rg`/syntax checks when that is enough.
- Do not add tests for pointless negatives or generic paths: unknown action
  rejection, obsolete names staying removed, deleted controls not existing,
  exact source text, or implementation-shape details unless behavior cannot be
  exercised directly.
- Before adding a new test, be able to state the failure it would catch. If the
  answer is just "proves I changed it" or "guards against someone reverting this
  exact cleanup," do not add the test.

## Deployment

[Bar Hanabi](https://hanabi.andrewfinke.com/) runs on Cloudflare. See the [release guide](docs/cloudflare.md) for the main-only publishing workflow and checks. Keep credentials and live data out of local builds.
