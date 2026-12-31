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

/** How many of a deleted user's chats one step looks after. */
const CHATS_PAGE = 1_000;

type Tx = TrackedTransaction<PrismaClient>;

/** One of the user's memberships: the chat, and their level there. */
interface Membership {
  readonly chatId: string;
  readonly level: string;
}

/**
 * In one page of the user's chats, which chats go (`alone`: nobody else is
 * left) and which members become Admin (`promote`: membership ids).
 * `others` holds every other member's level in those chats, one row per
 * chat and level, with the first to join: in a chat the user was an Admin
 * of whose other members hold no Admin, the member who joined first at the
 * highest level left (Moderate, else Read) becomes its Admin, so no chat is
 * left without one. A chat in `kept` stays as it is.
 */
function successors(
  chats: readonly Membership[],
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
  for (const { chatId, level } of chats) {
    if (kept.has(chatId)) continue;
    const ofChat = levels.get(chatId);
    if (ofChat === undefined) {
      alone.push(chatId);
    } else if (level === "Admin" && !ofChat.has("Admin")) {
      const first = ofChat.get("Moderate") ?? ofChat.get("Read");
      if (first !== undefined && first !== null) promote.push(first);
    }
  }
  return { alone, promote };
}

/**
 * One page of the user's chats (see `successors`). The user is counted out
 * of them first (`Chat.memberCount`, so the lists holding each hear the new
 * count), which holds their rows until the delete commits: a leave or a
 * removal running at the same time (SERIALIZABLE, and each writes the
 * count) waits for it or fails with CONFLICT, so the read of who is left
 * sees every change committed before. A change of level writes no count and
 * is not held back: an Admin who steps down at that moment can still leave
 * a chat without one, for a service-wide Admin to mend.
 */
async function leaveChats(tx: Tx, userId: string, chats: readonly Membership[]): Promise<void> {
  const ids = chats.map((chat) => chat.chatId);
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
  const { alone, promote } = successors(chats, others, kept);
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
 * 1. their chats, a page at a time (`leaveChats`): each counts them out
 *    (`Chat.memberCount`), one nobody else is left in goes, with its
 *    messages and memberships, and one they were the Admin of that is left
 *    without one gets one;
 * 2. their messages in the chats left, each chat whose latest activity was
 *    one of them moving back to the latest message left
 *    (`rewindChatActivity`);
 * 3. their documents and push subscriptions;
 * ── quickdraw-game:start ──
 * 4. their game scores, and the parties they host, which end.
 * ── quickdraw-game:end ──
 * ── quickdraw-experimental:start ──
 * 5. their boards, also when somebody is drawing on one, and what they have said at others;
 * 6. what they have chosen on the page with every input.
 * ── quickdraw-experimental:end ──
 *
 * The `users_count_out_of_chats` trigger (migration
 * 20261004200100_chat_member_count) stays as the database's own net: with
 * the memberships gone first, it finds none to count out.
 */
export async function deleteUserRows(tx: Tx, userId: string): Promise<void> {
  // a savepoint of the delete's transaction: each page takes the user's
  // memberships it looks after, so the next read finds the rest
  await tx.$transaction(async (inner) => {
    let found = CHATS_PAGE;
    while (found === CHATS_PAGE) {
      const page = await inner.chatMember.findMany({
        where: { userId },
        orderBy: { chatId: "asc" },
        select: { chatId: true, level: true },
        take: CHATS_PAGE,
      });
      found = page.length;
      if (found > 0) await leaveChats(inner, userId, page);
    }
  });

  // Their messages left in other chats: when each chat last heard from them
  const posted = await tx.message.groupBy({
    by: ["chatId"],
    where: { authorId: userId },
    _max: { createdAt: true },
  });
  await tx.message.deleteMany({ where: { authorId: userId } });
  await rewindChatActivity(
    tx,
    new Map(
      posted.flatMap((row) =>
        row._max.createdAt === null ? [] : [[row.chatId, row._max.createdAt] as const],
      ),
    ),
  );

  await tx.document.deleteMany({ where: { ownerId: userId } });
  await tx.pushSubscription.deleteMany({ where: { userId } });
  // ── quickdraw-experimental:start ──
  // an open board sees by this that its threads have changed (services/board/talk.ts)
  const updatedAt = new Date();
  const theirs = { words: { some: { userId } } };
  await tx.boardThread.updateMany({ where: theirs, data: { updatedAt } });
  await tx.boardWord.deleteMany({ where: { userId } });
  await tx.boardThread.deleteMany({ where: { userId } });
  await tx.board.deleteMany({ where: { ownerId: userId } });
  await tx.inputs.deleteMany({ where: { id: userId } });
  // ── quickdraw-experimental:end ──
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
