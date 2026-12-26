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
  reporter: [["list"], ["./reporter.ts"]],
  use: { locale: "en-US", timezoneId: "UTC", trace: "retain-on-failure" },
  webServer: {
    // Next keeps the pages it answered with inside its build, and turbo leaves
    // them there when it brings another build back
    command: "rm -rf .next-browser/server/route-cache && bun run start",
    cwd: "../web",
    env: { NEXT_DIST_DIR: ".next-browser", PORT: "0" },
    // stored as QD_WEB_PORT, for the workers
    wait: { stdout: /localhost:(?<qd_web_port>\d+)/ },
  },
  projects: APPS.flatMap((app) =>
    SCREENS.map(({ name, ...screen }) => ({
      name: `${app.name} ${name}`,
      testIgnore: app.pages === "all" ? "not-built.spec.ts" : [],
      use: { ...screen, app },
    })),
  ),
});
