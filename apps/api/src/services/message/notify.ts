import { push, type PushSource } from "@fitzzero/quickdraw-core/server";
import type { db as appDb } from "../../db.js";
import { qd } from "../../quickdraw.js";
import { createServiceLogger } from "../../utils/logger.js";

type Db = typeof appDb;

interface NewMessage {
  readonly chatId: string;
  readonly authorId: string;
  readonly text: string;
}

const logger = createServiceLogger("messageService");

/** The most members of a chat that a new message notifies. */
const MAX_NOTIFIED_MEMBERS = 500;

async function tellMembers(
  ctx: PushSource,
  db: Db,
  { chatId, authorId, text }: NewMessage,
): Promise<void> {
  // Read-only lookups on other services' models (mutations stay with them)
  const [chat, author, members] = await Promise.all([
    db.chat.findUnique({ where: { id: chatId }, select: { title: true } }),
    db.user.findUnique({ where: { id: authorId }, select: { name: true } }),
    db.chatMember.findMany({
      where: { chatId, userId: { not: authorId } },
      select: { userId: true },
      take: MAX_NOTIFIED_MEMBERS,
    }),
  ]);
  if (!chat) return;

  push.send(ctx, {
    to: members.map(({ userId }) => userId),
    title: chat.title,
    body: `${author?.name ?? "Someone"}: ${text}`,
    url: `/chats/${chatId}`,
    // One notification per chat: a newer message replaces the last one
    tag: `chat-${chatId}`,
  });
}

/**
 * Notifies the members of a chat of a new message, but for its author and
 * whoever has the app open (quickdraw's push kit skips them). postMessage
 * calls it after its write and doesn't wait: it runs in a unit of work of its
 * own (`detached`), and never fails the post or slows it down.
 */
export function notifyNewMessage(db: Db, message: NewMessage): void {
  // Without keys nobody gets a push, so no message pays for the look-ups
  if ((process.env.VAPID_PUBLIC_KEY ?? "") === "") return;
  void qd
    .run((ctx) => tellMembers(ctx, db, message), { detached: true })
    .catch((error: unknown) => {
      logger.error("Chat message push failed", { chatId: message.chatId, error });
    });
}
