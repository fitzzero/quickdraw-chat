/**
 * `bun run test:browser`: builds the web app, and then runs the tests. It ends with that command
 * (ends-with-its-run.ts), and what runs right now ends with it, also in the middle of a build.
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
await run("turbo", ["build:browser", "--output-logs=errors-only"], atRoot);
const playwright = ["--import", "./ends-with-its-run.ts", "node_modules/playwright/cli.js"];
await run("node", [...playwright, "test", ...process.argv.slice(2)], here);
