/**
 * Seed demo data for local development (the rows are demo.ts's).
 * Idempotent: skips when the demo admin already exists. Run with
 * `bun run db:seed`.
 */

import { DEMO_ADMIN_EMAIL, seedDemo } from "./demo.js";
import { disconnectPrisma, prisma } from "./index.js";

// Nobody waits for an answer here, so a query of a large seed may take ten minutes. The client reads
// this at its first query
process.env.DB_QUERY_TIMEOUT_MS ??= "600000";

async function main(): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email: DEMO_ADMIN_EMAIL } });
  if (existing) {
    console.log("Demo data already seeded — skipping.");
    return;
  }

  await seedDemo(prisma);

  console.log("Seeded demo users:");
  console.log(`  admin@demo.local      (Admin on all services)`);
  console.log(`  moderator@demo.local  (Moderate on chat/message/document)`);
  console.log(`  user@demo.local       (Read on userService only)`);
}

/** Seeds, then disconnects whichever way the seed went. */
async function run(): Promise<void> {
  try {
    await main();
  } catch (error: unknown) {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma();
  }
}

void run();
