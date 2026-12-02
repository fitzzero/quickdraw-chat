// A user's delete (the admin screens' adminDelete): the user's rows in every
// service go first, in the delete's transaction, through its tracked client,
// so every socket and list holding one of them hears it is gone. The
// database would cascade them untracked (`onDelete: Cascade`); what is left
// for it, the user's accounts and sessions, no service serves.

import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import { deleteChatRows } from "../chat/index.js";
import { rewindChatActivity } from "../message/index.js";
// ── quickdraw-game:start ──
import { PARTY_WORLD_KIND } from "@project/shared";
// ── quickdraw-game:end ──

/**
 * The time limit of a user delete's transaction, which first removes the
 * user's rows in every service (deleteUserRows): above Prisma's 5 s
 * default, for a user with many rows, and below `limits.callTimeoutMs`
 * (30 s by default) less the 2 s a transaction may wait to start, so a
 * caller never gets TIMEOUT for a delete that commits.
 */
export const USER_DELETE_TIMEOUT_MS = 20_000;

/** How many of the chats a deleted user is an Admin of one step looks after. */
const ADMINISTERED_CHATS_PAGE = 1_000;

type Tx = TrackedTransaction<PrismaClient>;

/**
 * In one page of the chats the user is an Admin of, which chats go
 * (`alone`: nobody else is left) and which members become Admin
 * (`promote`: membership ids). `others` holds every other member's level
 * in those chats, one row per chat and level, with the first to join: in a
 * chat whose other members hold no Admin, the member who joined first at
 * the highest level left (Moderate, else Read) becomes its Admin, so no
 * chat is left without one. A chat in `kept` stays as it is.
 */
function successors(
  chatIds: readonly string[],
  others: readonly { chatId: string; level: string; _min: { id: string | null } }[],
  kept: ReadonlySet<string>,
): { readonly alone: string[]; readonly promote: string[] } {
  const levels = new Map<string, Map<string, string | null>>();
  for (const row of others) {
    const ofChat = levels.get(row.chatId) ?? new Map<string, string | null>();
    ofChat.set(row.level, row._min.id);
    levels.set(row.chatId, ofChat);
  }
  const alone: string[] = [];
  const promote: string[] = [];
  for (const chatId of chatIds) {
    if (kept.has(chatId)) continue;
    const ofChat = levels.get(chatId);
    if (ofChat === undefined) {
      alone.push(chatId);
    } else if (!ofChat.has("Admin")) {
      const first = ofChat.get("Moderate") ?? ofChat.get("Read");
      if (first !== undefined && first !== null) promote.push(first);
    }
  }
  return { alone, promote };
}

/**
 * One page of the chats the user is an Admin of (see `successors`). The
 * user is counted out of them first (`Chat.memberCount`), which holds their
 * rows until the delete commits: a leave or a removal running at the same
 * time (SERIALIZABLE, and each writes the count) waits for it or fails with
 * CONFLICT, so the read of who is left sees every change committed before.
 * A change of level writes no count and is not held back: an Admin who
 * steps down at that moment can still leave a chat without one, for a
 * service-wide Admin to mend.
 */
async function leaveAdministered(
  tx: Tx,
  userId: string,
  chatIds: readonly string[],
): Promise<void> {
  const ids = [...chatIds];
  await tx.chat.updateMany({ where: { id: { in: ids } }, data: { memberCount: { decrement: 1 } } });
  await tx.chatMember.deleteMany({ where: { userId, chatId: { in: ids } } });
  // membership ids are cuids, which sort by creation: the smallest is the first to join
  const others = await tx.chatMember.groupBy({
    by: ["chatId", "level"],
    where: { chatId: { in: ids } },
    _min: { id: true },
  });
  const kept = new Set<string>();
  // ── quickdraw-game:start ──
  // a game world's chat (the world's, a party's) is its world's: it stays,
  // and nobody becomes its Admin (its members join to talk, not to run it)
  const worlds = await tx.gameWorld.groupBy({ by: ["chatId"], where: { chatId: { in: ids } } });
  for (const world of worlds) {
    if (world.chatId !== null) kept.add(world.chatId);
  }
  // ── quickdraw-game:end ──
  const { alone, promote } = successors(ids, others, kept);
  if (alone.length > 0) {
    await deleteChatRows(tx, alone);
    await tx.chat.deleteMany({ where: { id: { in: alone } } });
  }
  if (promote.length > 0) {
    await tx.chatMember.updateMany({ where: { id: { in: promote } }, data: { level: "Admin" } });
  }
}

/**
 * Removes a user's rows from every service, for a delete of the user that
 * follows in the same transaction (the users service's `prepare`):
 *
 * 1. the chats they are an Admin of, a page at a time (`leaveAdministered`):
 *    one they alone are left in goes, with its messages and memberships,
 *    and one they leave without an Admin gets one;
 * 2. their messages, each chat whose latest activity was one of them moving
 *    back to the latest message left (`rewindChatActivity`);
 * 3. their other memberships: each chat counts them out
 *    (`Chat.memberCount`), so the lists holding it hear the new count;
 * 4. their documents and push subscriptions;
 * ── quickdraw-game:start ──
 * 5. their game scores, and the parties they host, which end.
 * ── quickdraw-game:end ──
 *
 * The `users_count_out_of_chats` trigger (migration
 * 20261004200100_chat_member_count) stays as the database's own net: with
 * the memberships gone first, it finds none to count out.
 */
export async function deleteUserRows(tx: Tx, userId: string): Promise<void> {
  // a savepoint of the delete's transaction: each page takes the user's
  // Admin memberships it looks after, so the next read finds the rest
  await tx.$transaction(async (inner) => {
    let found = ADMINISTERED_CHATS_PAGE;
    while (found === ADMINISTERED_CHATS_PAGE) {
      const page = await inner.chatMember.findMany({
        where: { userId, level: "Admin" },
        orderBy: { chatId: "asc" },
        select: { chatId: true },
        take: ADMINISTERED_CHATS_PAGE,
      });
      found = page.length;
      if (found > 0)
        await leaveAdministered(
          inner,
          userId,
          page.map((row) => row.chatId),
        );
    }
  });

  // Their messages left in other chats: when each chat last heard from them
  const posted = await tx.message.groupBy({
    by: ["chatId"],
    where: { userId },
    _max: { createdAt: true },
  });
  await tx.message.deleteMany({ where: { userId } });
  await rewindChatActivity(
    tx,
    new Map(
      posted.flatMap((row) =>
        row._max.createdAt === null ? [] : [[row.chatId, row._max.createdAt] as const],
      ),
    ),
  );

  await tx.chat.updateMany({
    where: { members: { some: { userId } } },
    data: { memberCount: { decrement: 1 } },
  });
  await tx.chatMember.deleteMany({ where: { userId } });

  await tx.document.deleteMany({ where: { ownerId: userId } });
  await tx.pushSubscription.deleteMany({ where: { userId } });
  // ── quickdraw-game:start ──
  await tx.gameScore.deleteMany({ where: { userId } });
  // their parties end (the host's sockets, ended once the delete committed,
  // take everyone out of the rooms: the game's host-leave hook)
  await tx.gameWorld.updateMany({
    where: { kind: PARTY_WORLD_KIND, hostUserId: userId, closedAt: null },
    data: { closedAt: new Date(), code: null },
  });
  // ── quickdraw-game:end ──
}
