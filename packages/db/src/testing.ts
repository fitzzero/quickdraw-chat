import type { PrismaClient } from "../prisma/generated/prisma/client.js";
import { trackPrisma, type Tracked } from "@fitzzero/quickdraw-core/prisma";
import { resetDatabase as coreResetDatabase } from "@fitzzero/quickdraw-core/testing/prisma";
import { openDatabase } from "./client.js";

export { seedDemo, type DemoRows } from "./demo.js";
export { openDatabase };

const HOUR = 3_600_000;

let _testPrisma: PrismaClient | undefined;
let _testDb: Tracked<PrismaClient> | undefined;

/**
 * Inject a PrismaClient instance for the current worker.
 * Called by PGlite-based test setup to replace the default Postgres-backed client.
 */
export function setTestPrisma(client: PrismaClient): void {
  _testPrisma = client;
  _testDb = undefined;
}

function getTestPrisma(): PrismaClient {
  if (!_testPrisma) {
    const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
    if (connectionString === undefined || connectionString === "") {
      throw new Error(
        "No test database configured. Either call setTestPrisma() with a PGlite-backed client, " +
          "or set TEST_DATABASE_URL / DATABASE_URL environment variable.",
      );
    }
    // The same client as the server's. PostgreSQL takes 100 connections, and several workers share them.
    // Its limits go by the clock that a test can move: with the server's 20 s, a write that takes a
    // few milliseconds counts as lost once a test has let half a minute pass
    const limits = { limitMs: HOUR, connectMs: HOUR };
    _testPrisma = openDatabase(connectionString, { ...limits, max: 10, min: 0 }).client;
  }
  return _testPrisma;
}

// Lazy proxy: resolves the client on first use so PGlite setup can inject
// before anything touches the database.
/** The untracked test client: seed and inspect rows with it (nobody is told about its writes). */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a lazy proxy types itself by its target: no PrismaClient exists until first use, and the empty target is never read
export const testPrisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop): unknown {
    return Reflect.get(getTestPrisma(), prop);
  },
});

/**
 * The tracked test client, made exactly as the server's `db` is
 * (`trackPrisma` over the worker's database, typed `Tracked<PrismaClient>`):
 * pass it to `createTestApp`, so the services' writes reach the test
 * server's flush and its subscribers.
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a lazy proxy types itself by its target: no tracked client exists until first use, and the empty target is never read
export const testDb: Tracked<PrismaClient> = new Proxy({} as Tracked<PrismaClient>, {
  get(_target, prop): unknown {
    _testDb ??= trackPrisma(getTestPrisma());
    return Reflect.get(_testDb, prop);
  },
});

/**
 * Reset the test database by truncating all public tables (dynamic discovery,
 * deadlock retry — see quickdraw-core/testing/prisma).
 */
export async function resetDatabase(): Promise<void> {
  await coreResetDatabase(testPrisma);
}

/**
 * Seed test users with specific service access levels.
 */
export async function seedTestUsers(): Promise<{
  admin: { id: string; email: string };
  moderator: { id: string; email: string };
  regular: { id: string; email: string };
}> {
  const [admin, moderator, regular] = await Promise.all([
    testPrisma.user.create({
      data: {
        email: "admin@test.com",
        name: "Admin User",
        serviceAccess: {
          chatService: "Admin",
          userService: "Admin",
          messageService: "Admin",
        },
      },
      select: { id: true, email: true },
    }),
    testPrisma.user.create({
      data: {
        email: "moderator@test.com",
        name: "Moderator User",
        serviceAccess: {
          chatService: "Moderate",
        },
      },
      select: { id: true, email: true },
    }),
    testPrisma.user.create({
      data: {
        email: "user@test.com",
        name: "Regular User",
      },
      select: { id: true, email: true },
    }),
  ]);

  return { admin, moderator, regular };
}
