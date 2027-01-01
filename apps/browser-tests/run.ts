/**
 * `bun run test:browser`: builds the web app, and then runs the tests. What runs right now ends with this script, also in
 * the middle of a build (quickdraw's `runWatched`), and this script with the command that somebody has typed
 * (ends-with-its-run.ts). `bun run test:cloudflare` does the same with the web app as Cloudflare gets it
 * (cloudflare.config.ts).
 */

import { runWatched } from "@fitzzero/quickdraw-core/testing/browser";

const [first, ...others] = process.argv.slice(2);
const isCloudflare = first === "--cloudflare";
// The API's address as the tests know it (apps.ts), whatever somebody has set
if (isCloudflare) process.env.NEXT_PUBLIC_API_URL = "";
const build = isCloudflare ? "build:cloudflare" : "build:browser";
const asked = isCloudflare
  ? ["--config", "cloudflare.config.ts", ...others]
  : process.argv.slice(2);

// quickdraw-5.0 finding: `runWatched` gives the command's own exit code, and turbo says 0 after a signal, too. So the
// tests would begin although somebody has just ended the run
const run = { isOver: false };
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => {
    run.isOver = true;
  });
}
const built = await runWatched("turbo", [build, "--output-logs=errors-only"], { cwd: "../.." });
if (built !== 0 || run.isOver) process.exit(Math.max(built, 1));
process.exitCode = await runWatched("playwright", ["test", ...asked]);
