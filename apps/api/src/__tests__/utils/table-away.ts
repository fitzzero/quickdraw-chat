// The database is away for a while, or a part of it.

import { testPrisma } from "@project/db/testing";

/** Does something while this table isn't there. It always comes back, or every test after this one would fail too. */
export async function withoutTable(table: string, does: () => Promise<void>): Promise<void> {
  await testPrisma.$executeRawUnsafe(`ALTER TABLE "${table}" RENAME TO "${table}_away"`);
  try {
    await does();
  } finally {
    await testPrisma.$executeRawUnsafe(`ALTER TABLE "${table}_away" RENAME TO "${table}"`);
  }
}
