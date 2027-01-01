import type { Tracked } from "@fitzzero/quickdraw-core/prisma";
import { openDatabase } from "@fitzzero/quickdraw-core/prisma/postgres";
import { PrismaClient } from "../prisma/generated/prisma/client.js";

// The Prisma client module: `PrismaClient` as a value (for `new PrismaClient(...)`
// in tests) and as a type, and the types of every row.
export * from "../prisma/generated/prisma/client.js";

const database = openDatabase((options) => new PrismaClient(options));

/**
 * The app's database, as quickdraw opens it. Nothing connects before the first
 * use, so importing this needs no `DATABASE_URL`. `import * as database from
 * "@project/db"` is what `defineApp` takes (`apps/api/src/app.ts`).
 *
 * - `db` is tracked: every write through it reaches the pages that are
 *   subscribed. Handlers get it, and everything that somebody watches is
 *   written through it.
 * - `prisma` isn't: nobody hears of its writes. It's for seeds, scripts, the
 *   sessions and the first administrator's grants.
 *   ── quickdraw-game:start ──
 *   The guest sign-in creates its users through it too: nobody can be
 *   subscribed to a user made that moment.
 *   ── quickdraw-game:end ──
 * - `close` ends the connections. A script that doesn't call it never ends.
 * - `problem` says why the server must not start with these settings
 *   (`DB_QUERY_TIMEOUT_MS`, `DB_POOL_MAX`, `DB_POOL_MIN`).
 *
 * No query waits for ever: .claude/rules/database-patterns.md, "When the
 * database goes silent".
 */
// oxlint-disable-next-line typescript/unbound-method -- quickdraw says to take them out like this, and neither uses `this`
export const { prisma, close, problem } = database;
// quickdraw-5.0 finding: `db` has its type written out. The one that TypeScript finds by
// itself goes into the built types as a copy of quickdraw's mark, and `qd` takes no copy
export const db: Tracked<PrismaClient> = database.db;
