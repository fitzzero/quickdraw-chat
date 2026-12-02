// A chat's latest activity (`Chat.lastMessageAt`, the myChats order) when
// messages leave it: one message (deleteMessage, the admin screens) or a
// deleted user's messages in every chat (the users service's delete).

import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";

type Tx = TrackedTransaction<PrismaClient>;

/**
 * The time of the latest message left in each chat that has one: for one
 * chat (a message's delete) the newest entry of the messages'
 * `(chatId, createdAt)` index; for many (a user's delete) one grouped read,
 * which reads each chat's entries.
 */
async function latestMessages(tx: Tx, chatIds: readonly string[]): Promise<Map<string, Date>> {
  const [only, ...rest] = chatIds;
  if (only !== undefined && rest.length === 0) {
    const latest = await tx.message.findFirst({
      where: { chatId: only },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    return new Map(latest === null ? [] : [[only, latest.createdAt]]);
  }
  const rows = await tx.message.groupBy({
    by: ["chatId"],
    where: { chatId: { in: [...chatIds] } },
    _max: { createdAt: true },
  });
  return new Map(
    rows.flatMap((row) =>
      row._max.createdAt === null ? [] : [[row.chatId, row._max.createdAt] as const],
    ),
  );
}

/**
 * Messages are gone, the latest of them in each chat at `deleted.get(chatId)`:
 * each chat whose latest activity was no later than that moves back to the
 * latest message left, or to the chat's creation; a chat with a newer
 * message keeps its own. In the delete's transaction, through its tracked
 * client: a read of the chats, a read of their latest messages
 * (`latestMessages`), then each chat's own time.
 */
export async function rewindChatActivity(
  tx: Tx,
  deleted: ReadonlyMap<string, Date>,
): Promise<void> {
  if (deleted.size === 0) return;
  const chats = await tx.chat.findMany({
    where: { id: { in: [...deleted.keys()] } },
    select: { id: true, lastMessageAt: true, createdAt: true },
  });
  const behind = chats.filter((chat) => {
    const at = deleted.get(chat.id);
    return at !== undefined && chat.lastMessageAt <= at;
  });
  if (behind.length === 0) return;
  const latestOf = await latestMessages(
    tx,
    behind.map((chat) => chat.id),
  );
  // a time of its own for each chat: one write by id per chat, in a
  // savepoint of the caller's transaction (the per-row form of tracked writes)
  await tx.$transaction(async (inner) => {
    for (const chat of behind) {
      await inner.chat.update({
        where: { id: chat.id },
        data: { lastMessageAt: latestOf.get(chat.id) ?? chat.createdAt },
        select: { id: true },
      });
    }
  });
}
