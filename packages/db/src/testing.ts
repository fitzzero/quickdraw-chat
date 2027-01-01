import type { Tracked } from "@fitzzero/quickdraw-core/prisma";
import {
  type Database,
  type DatabaseOptions,
  openDatabase,
} from "@fitzzero/quickdraw-core/prisma/postgres";
import {
  testDatabase as oneForEachWorker,
  type TestDatabase,
} from "@fitzzero/quickdraw-core/testing/prisma";
import { PrismaClient } from "../prisma/generated/prisma/client.js";

export { seedDemo, type DemoRows } from "./demo.js";

/** A database of a test's own, opened as the server opens its one. Whoever opens it closes it. */
export function openTestDatabase(options: DatabaseOptions): Database<PrismaClient> {
  return openDatabase((made) => new PrismaClient(made), options);
}

/**
 * The tests' database, one for each worker: in memory, or on the PostgreSQL that `TEST_DATABASE_URL`
 * names. Nothing is open before `testDatabase.open()` or `eachTest(...)`, and its clients throw until
 * then. It is also what an app takes: `app.build({ database: testDatabase })`.
 *
 * `use(client)` puts another client in its place, for a test about the line itself, and `open()` leads
 * back.
 */
export const testDatabase: TestDatabase<PrismaClient> = oneForEachWorker(
  (options) => new PrismaClient(options),
  { migrations: new URL("../prisma/migrations", import.meta.url), name: "quickdraw-starter" },
);

// Both have their types written out, as `db` in index.ts has
/** The untracked test client: seed and inspect rows with it (nobody is told about its writes). */
export const testPrisma: PrismaClient = testDatabase.prisma;
/** The tracked one, made as the server's `db` is: what it writes reaches the test server's subscribers. */
export const testDb: Tracked<PrismaClient> = testDatabase.db;

/** Empties every table. */
export const resetDatabase = (): Promise<void> => testDatabase.reset();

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
