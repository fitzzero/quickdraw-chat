import { defineConfig } from "playwright/test";
import { APPS } from "./apps.js";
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
  forbidOnly: process.env.CI !== undefined,
  timeout: 30_000,
  // No picture is kept: a test takes one, and compares another with it (first-here.spec.ts)
  snapshotPathTemplate: "test-results/pictures/{projectName}/{testName}/{arg}{ext}",
  reporter: [["list"], ["./reporter.ts"]],
  use: { locale: "en-US", timezoneId: "UTC", trace: "retain-on-failure" },
  webServer: {
    // the folder stands for what another version's server kept: global-setup.ts
    // checks that this one starts without it
    command: "mkdir -p .next-browser/server/route-cache/of-another-version && bun run start",
    cwd: "../web",
    env: { NEXT_DIST_DIR: ".next-browser", PORT: "0" },
    // stored as QD_WEB_PORT, for the workers
    wait: { stdout: /localhost:(?<qd_web_port>\d+)/ },
  },
  projects: [
    ...APPS.flatMap((app) =>
      SCREENS.map(({ name, ...screen }) => ({
        name: `${app.name} ${name}`,
        testIgnore: app.pages === "all" ? "not-built.spec.ts" : [],
        use: { ...screen, app },
      })),
    ),
    // ── quickdraw-experimental:start ──
    // Its pages in their other look, where the same has to be true
    ...APPS.filter(({ path }) => path === "/experimental").flatMap((app) =>
      SCREENS.map(({ name, ...screen }) => ({
        name: `${app.name} ${name}, glass`,
        testMatch:
          /(?:account|chats?|details|first|frame|landing|mine|not-built|pages|profile|sign-in)(?:-here)?\.spec\.ts$/u,
        use: { ...screen, app, look: "quickdraw" as const },
      })),
    ),
    // ── quickdraw-experimental:end ──
  ],
});
