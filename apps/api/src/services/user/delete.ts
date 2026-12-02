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

/** The most chats a deleted user administers whose Admins the delete looks after. */
const MAX_ADMINISTERED_CHATS = 1_000;

type Tx = TrackedTransaction<PrismaClient>;

/**
 * The chats the user is an Admin of: those where nobody else is left go
 * (`alone`), and in those whose other members hold no Admin, the member who
 * joined first at the highest level left (Moderate, else Read) becomes their
 * Admin (`promote`: membership ids), so no chat is left without one. A chat
 * the user is a member of below Admin (the game's world chat, which has no
 * Admin) only loses the member.
 */
async function administeredChats(
  tx: Tx,
  userId: string,
): Promise<{ readonly alone: string[]; readonly promote: string[] }> {
  const admin = await tx.chatMember.findMany({
    where: { userId, level: "Admin" },
    select: { chatId: true },
    take: MAX_ADMINISTERED_CHATS,
  });
  if (admin.length === 0) return { alone: [], promote: [] };
  // Every other member's level in those chats, one row per chat and level,
  // with the first to join (membership ids are cuids, which sort by creation)
  const others = await tx.chatMember.groupBy({
    by: ["chatId", "level"],
    where: { chatId: { in: admin.map((row) => row.chatId) }, userId: { not: userId } },
    _min: { id: true },
  });
  const levels = new Map<string, Map<string, string | null>>();
  for (const row of others) {
    const ofChat = levels.get(row.chatId) ?? new Map<string, string | null>();
    ofChat.set(row.level, row._min.id);
    levels.set(row.chatId, ofChat);
  }
  const alone: string[] = [];
  const promote: string[] = [];
  for (const { chatId } of admin) {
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
 * Removes a user's rows from every service, for a delete of the user that
 * follows in the same transaction (the users service's `prepare`):
 *
 * 1. their chats: a chat they alone are left in goes, with its messages and
 *    memberships; one they leave without an Admin gets one (see
 *    `administeredChats`); every other chat counts them out
 *    (`Chat.memberCount`) and loses their membership, so the lists holding
 *    it hear the new count;
 * 2. their messages, each chat whose latest activity was one of them moving
 *    back to the latest message left (`rewindChatActivity`);
 * 3. their documents and push subscriptions;
 * 4. their game scores, and the parties they host, which end.
 *
 * The `users_count_out_of_chats` trigger (migration
 * 20261004200100_chat_member_count) stays as the database's own net: with
 * the memberships gone first, it finds none to count out.
 */
export async function deleteUserRows(tx: Tx, userId: string): Promise<void> {
  const { alone, promote } = await administeredChats(tx, userId);
  if (alone.length > 0) {
    await deleteChatRows(tx, alone);
    await tx.chat.deleteMany({ where: { id: { in: alone } } });
  }
  if (promote.length > 0) {
    await tx.chatMember.updateMany({ where: { id: { in: promote } }, data: { level: "Admin" } });
  }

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
