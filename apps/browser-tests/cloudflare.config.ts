import { defineConfig } from "playwright/test";
import config from "./playwright.config.js";

/**
 * `bun run test:cloudflare`: the web app as Cloudflare gets it (apps/web-cloudflare), in the server that runs there.
 * Only that one is another, so these are the tests about what a server says: which address has which page, who gets
 * which app, and what is there before any script. And a phone hears the same from it as a desk.
 */
export default defineConfig({
  ...config,
  testMatch: [
    "frame.spec.ts",
    // ── quickdraw-experimental:start ──
    "both-apps.spec.ts",
    "first-here.spec.ts",
    "scripts-here.spec.ts",
    // ── quickdraw-experimental:end ──
  ],
  projects: config.projects?.filter(({ name = "" }) => name.endsWith(" desk")),
  globalSetup: "./cloudflare-setup.ts",
  webServer: {
    // It ends with this process, as Next's server does (playwright.config.ts)
    command:
      "exec node --import ../browser-tests/ends-with-its-run.ts node_modules/wrangler/bin/wrangler.js dev --port 0 --inspector-port 0 --show-interactive-dev-session=false",
    cwd: "../web-cloudflare",
    env: { BEGUN_BY: String(process.pid) },
    wait: { stdout: /Ready on http:\/\/localhost:(?<qd_web_port>\d+)/ },
  },
});
