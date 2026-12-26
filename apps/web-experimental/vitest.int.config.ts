import { defineConfig } from "vitest/config";

// The live part against the real server (`*.int.test.ts`): the API's services
// on quickdraw's test server. The database set-up is the API's own, always on
// PGlite, as in apps/web/vitest.int.config.ts. @project/db is a dev dependency
// only so that turbo builds it before these tests.
delete process.env.TEST_DATABASE_URL;

export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    globalSetup: ["../api/src/__tests__/utils/global-setup.ts"],
    setupFiles: ["../api/src/__tests__/setup.ts"],
    pool: "forks",
  },
});
