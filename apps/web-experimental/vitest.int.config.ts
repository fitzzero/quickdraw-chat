import { defineConfig } from "vitest/config";
import { landing } from "./scripts/standard.ts";

// The live part against the real server (`*.int.test.ts`): the API's services
// on quickdraw's test server. The database set-up is the API's own, always on
// PGlite, as in apps/web/vitest.int.config.ts.
delete process.env.TEST_DATABASE_URL;

export default defineConfig({
  // The build writes these into the pages' code (scripts/parts.ts)
  define: {
    API_URL: '"http://localhost:4000"',
    WATCHING: "false",
    LANDING: JSON.stringify(landing()),
  },
  test: {
    include: ["src/**/*.int.test.ts"],
    globalSetup: ["../api/src/__tests__/utils/global-setup.ts"],
    setupFiles: ["../api/src/__tests__/setup.ts"],
    pool: "forks",
    // Only there to end what hangs (.claude/rules/testing-patterns.md)
    testTimeout: 60_000,
  },
});
