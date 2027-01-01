// Integration test setup. Dual-mode database:
// - Real PostgreSQL (TEST_DATABASE_URL set, e.g. CI): each worker gets its own
//   database cloned from the migrated template by global-setup.
// - PGlite (no TEST_DATABASE_URL, local default): boot an in-memory PGlite
//   from the cached template dump — no PostgreSQL required.
import { PrismaClient } from "@project/db";
import { closeTestDatabase, resetDatabase, setTestPrisma } from "@project/db/testing";
import {
  openPgliteFromTemplate,
  withSavepoints,
  workerDatabaseUrl,
} from "@fitzzero/quickdraw-core/testing/prisma";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { waitPatiently } from "./utils/patient-wait.js";
import { TEST_TEMPLATE } from "./utils/test-template.js";

waitPatiently();

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "error";
process.env.ENABLE_DEV_CREDENTIALS = "true";
// The sign-in's settings, whatever this machine has (utils/auth.ts)
process.env.JWT_SECRET = "test-jwt-secret-of-at-least-32-characters";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.API_URL = "http://localhost:4000";
// No test sends a real push, whatever this machine has
process.env.VAPID_PUBLIC_KEY = "";
process.env.VAPID_PRIVATE_KEY = "";
process.env.VAPID_SUBJECT = "";

// Set default service access for tests (matches production behavior)
// userService:Read allows any authenticated user to view profiles
process.env.SERVICE_DEFAULT_ACCESS = "userService:Read";

if (process.env.TEST_DATABASE_URL !== undefined && process.env.TEST_DATABASE_URL !== "") {
  // Real PostgreSQL mode: rewrite TEST_DATABASE_URL to the worker-specific
  // database so the lazy testPrisma in @project/db/testing picks it up.
  const poolId = process.env.VITEST_POOL_ID ?? "0";
  process.env.TEST_DATABASE_URL = workerDatabaseUrl(process.env.TEST_DATABASE_URL, poolId);

  // After the test file's own afterAll, which closes its server first
  afterAll(async () => {
    await closeTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });
} else {
  // PGlite mode: this worker's own database, from the template global-setup
  // built (read through Node's Blob, so under the web's jsdom too).
  // withSavepoints: on a Prisma that nests transactions (7.5 and later), a
  // nested tx.$transaction(...) runs here as on PostgreSQL, which
  // pglite-prisma-adapter alone cannot (it has no savepoints)
  const { PrismaPGlite } = await import("pglite-prisma-adapter");

  let pglite: Awaited<ReturnType<typeof openPgliteFromTemplate>>;

  // It takes a second, and on a busy computer more than the ten that a hook has
  beforeAll(async () => {
    pglite = await openPgliteFromTemplate(TEST_TEMPLATE);
    setTestPrisma(new PrismaClient({ adapter: withSavepoints(new PrismaPGlite(pglite)), log: [] }));
  }, 60_000);

  afterAll(async () => {
    await pglite.close();
  });

  beforeEach(async () => {
    await resetDatabase();
  });
}
