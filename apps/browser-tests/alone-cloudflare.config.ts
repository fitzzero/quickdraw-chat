import { browserTests } from "@fitzzero/quickdraw-core/testing/browser";
import { alone } from "./alone.config.js";

/**
 * `bun run test:alone-cloudflare`: the quickdraw-ui app without the standard one, as Cloudflare gets it
 * (apps/web-cloudflare/alone), in the server that runs there. The same tests as on quickdraw-ui's own server, and those
 * about what is there before any script.
 */
export default browserTests({
  ...alone,
  testMatch: [
    "files-here.spec.ts",
    "first-here.spec.ts",
    "frame.spec.ts",
    "scripts-here.spec.ts",
    "sign-in.spec.ts",
    "sign-in-here.spec.ts",
  ],
  // There's no standard app to change over to (first-here.spec.ts)
  grepInvert: /changes over to the standard app/u,
  web: {
    command:
      "wrangler dev --config alone/wrangler.jsonc --port 0 --inspector-port 0 --show-interactive-dev-session=false",
    cwd: "../web-cloudflare",
    // The line in which it's ready, and not the first one with an address
    stdout: /Ready on http:\/\/localhost:(?<qd_web_port>\d+)/,
  },
});
