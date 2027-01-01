import { browserTests, type BrowserTestsOptions } from "@fitzzero/quickdraw-core/testing/browser";
import type { PlaywrightTestProject } from "playwright/test";
import {
  API_URL,
  APPS,
  // ── quickdraw-experimental:start ──
  QUICKDRAW_UI,
  // ── quickdraw-experimental:end ──
} from "./apps.js";
import type { ProjectOptions } from "./fixtures.js";

const SCREENS = [
  { name: "desk", viewport: { width: 1280, height: 800 } },
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

// First all of the desk, and then all of the phone: both have as many tests, so of the
// six machines in CI (`--shard`) three take the desk, and three the phone
const projects: PlaywrightTestProject<ProjectOptions>[] = SCREENS.flatMap(({ name, ...screen }) => [
  ...APPS.map((app) => ({ name: `${app.name} ${name}`, use: { ...screen, app } })),
  // ── quickdraw-experimental:start ──
  // Its pages in their other look, where the same has to be true
  {
    name: `${QUICKDRAW_UI.name} ${name}, glass`,
    testMatch:
      /(?:account|admin|chats?|details|files|first|frame|home|inputs|landing|letters|mine|pages|profile|sign-in|tree)(?:-here)?\.spec\.ts$/u,
    use: { ...screen, app: QUICKDRAW_UI, look: "quickdraw" as const },
  },
  // ── quickdraw-experimental:end ──
]);

/** What both configs have: this one, and that of the web app on Cloudflare (cloudflare.config.ts). */
export const options: BrowserTestsOptions = {
  app: "../api/src/app.ts",
  // Without it, quickdraw takes packages/db/src/testing.ts. The API's own helpers have the built one, so that would be
  // another copy, with another database
  database: "@project/db/testing",
  seed: "seedDemo",
  apiUrl: API_URL,
  env: { SERVICE_DEFAULT_ACCESS: "userService:Read" },
  // ── quickdraw-game:start ──
  onStart: async () => (await import("./game/world.js")).startWorld(),
  onStop: async () => {
    (await import("./game/world.js")).stopWorld();
  },
  // ── quickdraw-game:end ──
  web: {
    // The folder stands for what another version's server kept: global-setup.ts
    // checks that this one starts without it
    command:
      "mkdir -p .next-browser/server/route-cache/of-another-version && next start -H 0.0.0.0",
    env: { NEXT_DIST_DIR: ".next-browser" },
  },
  globalSetup: "./global-setup.ts",
  // For global-setup.ts: before this, Next can't have written anything into its build
  metadata: { start: Date.now() },
  // No picture is kept: a test takes one, and compares another with it
  snapshotPathTemplate: "test-results/pictures/{projectName}/{testName}/{arg}{ext}",
  reporter: [["list"], ["./reporter.ts"]],
  projects,
};

/** `bun run test:browser` (turbo builds the web app for it first). */
export default browserTests(options);
