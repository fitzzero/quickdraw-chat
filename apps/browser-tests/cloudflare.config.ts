import { browserTests } from "@fitzzero/quickdraw-core/testing/browser";
import { BEGUN_BY, endsWithPlaywright, options } from "./playwright.config.js";

/**
 * `bun run test:cloudflare`: the web app as Cloudflare gets it (apps/web-cloudflare), in the server that runs there.
 * Only that one is another, so these are the tests about what a server says: which address has which page, who gets
 * which app, and what is there before any script. And a phone hears the same from it as a desk.
 */
export default browserTests({
  ...options,
  testMatch: [
    "frame.spec.ts",
    // ── quickdraw-experimental:start ──
    "both-apps.spec.ts",
    "first-here.spec.ts",
    "scripts-here.spec.ts",
    // ── quickdraw-experimental:end ──
  ],
  projects: options.projects?.filter(({ name = "" }) => name.endsWith(" desk")),
  // What global-setup.ts checks is about Next's own server
  globalSetup: [],
  web: {
    command: endsWithPlaywright(
      "node_modules/wrangler/bin/wrangler.js dev --port 0 --inspector-port 0 --show-interactive-dev-session=false",
    ),
    env: { BEGUN_BY },
    cwd: "../web-cloudflare",
    // The line in which it's ready, and not the first one with an address
    stdout: /Ready on http:\/\/localhost:(?<qd_web_port>\d+)/,
  },
});
