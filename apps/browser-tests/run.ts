/**
 * `bun run test:browser`: builds the web app, and then runs the tests. It ends with that command
 * (ends-with-its-run.ts), and what runs right now ends with it, also in the middle of a build.
 * `bun run test:cloudflare` does the same with the web app as Cloudflare gets it (cloudflare.config.ts).
 */

import { type ChildProcess, spawn } from "node:child_process";

let running: ChildProcess | undefined;
process.on("exit", () => running?.kill());
for (const signal of ["SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => process.exit(1));
}
// Playwright says then what it has seen so far, so this one waits for it
process.on("SIGINT", () => running?.kill("SIGINT"));

/** Whatever comes after it has to wait until it went well. */
async function run(command: string, args: readonly string[], cwd: string): Promise<void> {
  const env = { ...process.env, BEGUN_BY: String(process.pid) };
  const child = spawn(command, args, { cwd, env, stdio: "inherit" });
  running = child;
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (code !== 0) process.exit(code ?? 1);
}

const [atRoot, here] = ["../..", "."];
const [first, ...others] = process.argv.slice(2);
const isCloudflare = first === "--cloudflare";
// The API's address as the tests know it (apps.ts), whatever somebody has set
if (isCloudflare) process.env.NEXT_PUBLIC_API_URL = "";
const build = isCloudflare ? "build:cloudflare" : "build:browser";
await run("turbo", [build, "--output-logs=errors-only"], atRoot);
const playwright = ["--import", "./ends-with-its-run.ts", "node_modules/playwright/cli.js", "test"];
const asked = isCloudflare
  ? ["--config", "cloudflare.config.ts", ...others]
  : process.argv.slice(2);
await run("node", [...playwright, ...asked], here);
