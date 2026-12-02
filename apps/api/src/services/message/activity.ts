// A chat's latest activity (`Chat.lastMessageAt`, the myChats order) when
// messages leave it: one message (deleteMessage, the admin screens) or a
// deleted user's messages in every chat (the users service's delete).

import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";

/**
 * Messages are gone, the latest of them in each chat at `deleted.get(chatId)`:
 * each chat whose latest activity was no later than that moves back to the
 * latest message left, or to the chat's creation; a chat with a newer
 * message keeps its own. In the delete's transaction, through its tracked
 * client: two reads for any number of chats, then each chat's own time.
 */
export async function rewindChatActivity(
  tx: TrackedTransaction<PrismaClient>,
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
  const latest = await tx.message.groupBy({
    by: ["chatId"],
    where: { chatId: { in: behind.map((chat) => chat.id) } },
    _max: { createdAt: true },
  });
  const latestOf = new Map(latest.map((row) => [row.chatId, row._max.createdAt]));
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
