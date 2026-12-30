import { admin, anyOf, inherit, owner } from "@fitzzero/quickdraw-core/server";
import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import { chatContract, messageContract } from "@project/shared";
import type { db as appDb } from "../../db.js";
import { qd } from "../../quickdraw.js";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { notifyNewMessage } from "../push-subscription/index.js";
import { rewindChatActivity } from "./activity.js";

// A user's delete removes their messages in every chat, as deleteMessage does one
export { rewindChatActivity } from "./activity.js";

type Db = typeof appDb;

const logger = createServiceLogger("messageService");

/**
 * Whether a message can be stored although its transaction failed. Then its id is there already, or
 * the database gave no answer (TIMEOUT).
 */
function mayBeStored(error: unknown): boolean {
  return (
    error instanceof Error && "code" in error && ["P2002", "TIMEOUT"].includes(String(error.code))
  );
}

/**
 * Tells the chat of a message that is stored, although its transaction said otherwise: only one that
 * is known to have committed tells anybody. Nobody waits for that. It looks first, and touches only
 * what it has found. When quickdraw can't read a row that was touched, since the database is still
 * away, it makes every list on this server load anew, those of other chats too.
 */
function tellOf(db: Db, where: { readonly id: string; readonly chatId: string }): void {
  void qd
    .run(
      async ({ touch }) => {
        const found = await db.message.findUnique({ where, select: { id: true } });
        if (found === null) return;
        touch(messageContract, where.id);
        touch(chatContract, where.chatId);
      },
      { detached: true },
    )
    .catch((error: unknown) => {
      logger.warn("Nobody knows whether a message is stored", {
        id: where.id,
        ...errorMeta(error),
      });
    });
}

/**
 * Messages: access inherited from the chat a message belongs to, which is
 * also what opens a chat's `byChat` history (its anchor), so everyone who may
 * read the chat sees every message in it, and nobody else does. The author
 * holds Admin on their own messages on top (`owner("authorId")`), so they may
 * delete them.
 */
export const messageService = qd.defineService(messageContract, {
  model: "message",
  access: anyOf(inherit({ from: chatContract, via: "chatId" }), owner("authorId")),
  // postMessage keeps its chat's lastMessageAt current
  writes: ["chat"],
  collections: { byChat: { anchor: chatContract } },
  project: {
    withAuthor: {
      select: {
        chatId: true,
        authorId: true,
        text: true,
        role: true,
        createdAt: true,
        author: { select: { id: true, name: true, image: true } },
      },
      map: (row: {
        id: string;
        chatId: string;
        authorId: string;
        text: string;
        role: string;
        createdAt: Date;
        author: { id: string; name: string | null; image: string | null };
      }) => ({
        id: row.id,
        chatId: row.chatId,
        authorId: row.authorId,
        text: row.text,
        role: row.role,
        createdAt: row.createdAt.toISOString(),
        author: row.author,
        // old names: a page from before the deploy reads these. They go with the release after this one
        userId: row.authorId,
        user: row.author,
        content: row.text,
      }),
    },
  },
  methods: {
    postMessage: {
      // a member of the chat, at Read or above: the chat's policy decides
      access: { scope: "Read", of: chatContract, id: "chatId" },
      // the input's optional id is one the sender made for the row this
      // method creates, so there is no row of it to check
      rowless: true,
      handler: async ({ input, ctx, db }) => {
        const posting = db.$transaction(async (tx) => {
          const created = await tx.message.create({
            data: {
              // The id the sender made (the web's sends carry one), else the
              // database's. A create never overwrites: an id that exists fails
              // it as a unique violation, which reaches the caller as CONFLICT,
              // so a send repeated after a lost answer writes nothing twice
              id: input.id,
              chatId: input.chatId,
              authorId: ctx.principal.userId,
              text: input.text,
              role: input.role ?? "user",
            },
            select: { id: true, chatId: true, authorId: true, text: true, createdAt: true },
          });
          // The chat's latest activity: the myChats lists order by it
          await tx.chat.update({
            where: { id: input.chatId },
            data: { lastMessageAt: created.createdAt },
            select: { id: true },
          });
          return created;
        });
        const message = await posting.catch((error: unknown) => {
          const { id, chatId } = input;
          if (id !== undefined && mayBeStored(error)) tellOf(db, { id, chatId });
          throw error;
        });
        // Web push to the members with no live socket; never fails the post
        notifyNewMessage(db, message);
        return { id: message.id };
      },
    },
    // quickdraw: hand-written because it answers { id, deleted } as the chat window expects, and moves the chat's latest activity back when its latest message goes; the read/write kit's delete answers null
    deleteMessage: {
      // its author, the chat's Admins, or a service-wide Admin grant
      access: { service: "Admin", entry: "Admin" },
      handler: async ({ input, db }) => {
        await db.$transaction(async (tx) => {
          const deleted = await tx.message.delete({
            where: { id: input.id },
            select: { chatId: true, createdAt: true },
          });
          // when it was its chat's latest, the chat's activity moves back
          await rewindChatActivity(tx, new Map([[deleted.chatId, deleted.createdAt]]));
        });
        return { id: input.id, deleted: true as const };
      },
    },
    ...admin.handlers(messageContract, {
      displayName: "Messages",
      // a message the admin screens delete moves its chat's activity back too
      onWrite: async ({ method, before }, _ctx, tx: TrackedTransaction<PrismaClient>) => {
        if (method === "adminDelete" && before !== undefined) {
          await rewindChatActivity(tx, new Map([[before.chatId, new Date(before.createdAt)]]));
        }
      },
    }),
  },
});
