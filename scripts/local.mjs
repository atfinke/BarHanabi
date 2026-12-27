// Serve the exact built preview with a local, automatically migrated D1 database.
import { runtime, migrate } from "../test-support/runtime.mjs";
import { resolve } from "node:path";
const mf = runtime(resolve(".local"), { inspect: false, port: Number(process.env.PORT || 8787) });
try {
  const url = await mf.ready;
  await migrate(mf);
  console.log("Bar Hanabi listening on", url.origin);
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, async () => {
    await mf.dispose();
    process.exit(0);
  });
} catch (error) {
  await mf.dispose();
  throw error;
}
