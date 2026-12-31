import { availableParallelism } from "node:os";
import { defineConfig } from "playwright/test";
import {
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

/** `bun run test:browser` (turbo builds the web app for it first). */
export default defineConfig<ProjectOptions>({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: true,
  // Playwright counts all cores of a machine, and a container gets only some of them. Each worker has a browser and a
  // server of its own, so too many of them run out of memory
  workers: Math.max(1, Math.floor(availableParallelism() / 2)),
  forbidOnly: process.env.CI !== undefined,
  // Only there to end what hangs. A test waits for what the page shows, and that takes a busy
  // computer several times as long as a quick one
  timeout: 90_000,
  expect: { timeout: 20_000 },
  // No picture is kept: a test takes one, and compares another with it
  snapshotPathTemplate: "test-results/pictures/{projectName}/{testName}/{arg}{ext}",
  reporter: [["list"], ["./reporter.ts"]],
  use: { locale: "en-US", timezoneId: "UTC", trace: "retain-on-failure" },
  webServer: {
    // the folder stands for what another version's server kept: global-setup.ts
    // checks that this one starts without it. `exec` and Next itself, instead of
    // `bun run start`, so that nobody stands between the server and this process,
    // with which it ends (ends-with-its-run.ts)
    command:
      "mkdir -p .next-browser/server/route-cache/of-another-version && exec node --import ../browser-tests/ends-with-its-run.ts node_modules/next/dist/bin/next start -H 0.0.0.0 -p 0",
    cwd: "../web",
    env: { NEXT_DIST_DIR: ".next-browser", BEGUN_BY: String(process.pid) },
    // stored as QD_WEB_PORT, for the workers
    wait: { stdout: /localhost:(?<qd_web_port>\d+)/ },
  },
  // First all of the desk, and then all of the phone: both have as many tests, so of the
  // six machines in CI (`--shard`) three take the desk, and three the phone
  projects: SCREENS.flatMap(({ name, ...screen }) => [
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
  ]),
});
