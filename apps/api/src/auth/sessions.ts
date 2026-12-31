// Where signed-in sessions live: the auth routes kit's SessionStore over the
// Session table. Sessions are not live data, so they are written through the
// untracked client (nobody subscribes to them); the routes revoke a row at
// logout, and `socketAuth` reads it on every handshake, so a revoked session
// stops authenticating at once.

import type { AuthSession, SessionStore } from "@fitzzero/quickdraw-core/server/auth";
import type { PrismaClient } from "@project/db";

const SESSION_FIELDS = { id: true, userId: true, expiresAt: true } as const;

/** The SessionStore over `client`'s Session table. */
export function prismaSessions(client: Pick<PrismaClient, "session">): SessionStore {
  return {
    create: (userId, meta): Promise<AuthSession> =>
      client.session.create({
        data: {
          userId,
          provider: meta.provider,
          expiresAt: meta.expiresAt,
          userAgent: meta.userAgent ?? null,
          ip: meta.ip ?? null,
        },
        select: SESSION_FIELDS,
      }),
    get: (id) => client.session.findUnique({ where: { id }, select: SESSION_FIELDS }),
    revoke: (id) => client.session.deleteMany({ where: { id } }),
    revokeAll: (userId) => client.session.deleteMany({ where: { userId } }),
  };
}

/** How many expired sessions one step of the cleanup deletes. */
const SESSIONS_PAGE = 1000;

/**
 * Delete all sessions past their expiry. Returns deleted count.
 * Expired rows are already refused at sign-in time — this is hygiene so the
 * table doesn't grow unbounded (run periodically, see index.ts).
 *
 * It goes a page at a time, with no transaction around the pages: the database
 * stops a statement that takes too long and undoes it (`packages/db/src/client.ts`),
 * so one delete of very many rows would begin anew each hour and never end.
 * What a page has deleted stays deleted.
 */
export async function deleteExpiredSessions(
  client: Pick<PrismaClient, "session">,
  now: Date = new Date(),
): Promise<number> {
  let deleted = 0;
  let found = SESSIONS_PAGE;
  // By what was found, not deleted: another server may have deleted the same page first
  while (found === SESSIONS_PAGE) {
    const rows = await client.session.findMany({
      where: { expiresAt: { lt: now } },
      select: { id: true },
      orderBy: { expiresAt: "asc" },
      take: SESSIONS_PAGE,
    });
    found = rows.length;
    if (found > 0) {
      const result = await client.session.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });
      deleted += result.count;
    }
  }
  return deleted;
}
