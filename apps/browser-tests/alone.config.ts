import { browserTests, type BrowserTestsOptions } from "@fitzzero/quickdraw-core/testing/browser";
import { options } from "./playwright.config.js";

/**
 * `bun run test:alone`: the quickdraw-ui app without the standard one, on the server that quickdraw-ui brings along
 * (apps/web-experimental/scripts/alone.ts). Only that one is another, so these are the tests about what a server says, and
 * one way through the app. Those that compare it with the standard app aren't among them.
 */
export const alone: BrowserTestsOptions = {
  ...options,
  testMatch: [
    "files-here.spec.ts",
    "frame.spec.ts",
    "scripts-here.spec.ts",
    "sign-in.spec.ts",
    "sign-in-here.spec.ts",
  ],
  projects: options.projects?.filter(({ name }) => name === "quickdraw-ui desk"),
  globalSetup: "./alone-setup.ts",
  web: { command: "quickdraw-ui start", cwd: "../web-experimental" },
};

export default browserTests(alone);
