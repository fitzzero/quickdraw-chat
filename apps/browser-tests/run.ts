/**
 * `bun run test:browser`: builds the web app, and then runs the tests. What runs right now ends with this script, also in
 * the middle of a build (quickdraw's `runWatched`), and this script with the command that somebody has typed
 * (ends-with-its-run.ts). `bun run test:cloudflare` does the same with the web app as Cloudflare gets it
 * (cloudflare.config.ts).
 * ── quickdraw-experimental:start ──
 * And `bun run test:alone` with the quickdraw-ui app on a server of its own (alone.config.ts), and
 * `bun run test:alone-cloudflare` with the same as Cloudflare gets it (alone-cloudflare.config.ts).
 * ── quickdraw-experimental:end ──
 */

import { runWatched } from "@fitzzero/quickdraw-core/testing/browser";

const [first, ...others] = process.argv.slice(2);
/** The other servers, and what each of them needs: `--cloudflare` is for cloudflare.config.ts. */
const BUILDS = {
  cloudflare: "build:cloudflare",
  // ── quickdraw-experimental:start ──
  alone: "build:alone",
  "alone-cloudflare": "build:alone",
  // ── quickdraw-experimental:end ──
};
const [server, build] = Object.entries(BUILDS).find(([name]) => first === `--${name}`) ?? [
  undefined,
  "build:browser",
];
// The API's address as the tests know it (apps.ts), whatever somebody has set
if (server !== undefined) process.env.NEXT_PUBLIC_API_URL = "";
const asked =
  server === undefined ? process.argv.slice(2) : ["--config", `${server}.config.ts`, ...others];

const built = await runWatched("turbo", [build, "--output-logs=errors-only"], { cwd: "../.." });
process.exitCode = built === 0 ? await runWatched("playwright", ["test", ...asked]) : built;
