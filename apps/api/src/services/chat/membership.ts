// A chat's members: the roster as the app shows it, and the one way a
// membership changes (invite, change of level, removal, leaving), under the
// sharing kit's rules, one of them stricter (checkChange).

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { meetsLevel, serviceGrant, type Principal } from "@fitzzero/quickdraw-core/server";
import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import type { AccessLevel, ChatMemberDTO } from "@project/shared";
import type { db as appDb } from "../../db.js";

type Db = typeof appDb;

/** The most members `getChatMembers` lists, and `memberUpdate` carries. */
const MAX_LISTED_MEMBERS = 500;

/** The levels a membership row holds (`ChatMember.level`), or `null` for anything else. */
function memberLevel(value: string | undefined): AccessLevel | null {
  return value === "Read" || value === "Moderate" || value === "Admin" ? value : null;
}

/** The higher of two levels; `null` when neither is one. */
function higherLevel(a: AccessLevel | null, b: AccessLevel | null): AccessLevel | null {
  if (a === null) return b;
  return b !== null && !meetsLevel(a, b) ? b : a;
}

/** A chat's members, oldest first, each with their level and public profile. */
export async function listMembers(db: Db, chatId: string): Promise<ChatMemberDTO[]> {
  const rows = await db.chatMember.findMany({
    where: { chatId },
    select: {
      id: true,
      userId: true,
      level: true,
      user: { select: { id: true, name: true, image: true } },
    },
    orderBy: { createdAt: "asc" },
    take: MAX_LISTED_MEMBERS,
  });
  return rows.map((row) => ({ ...row, level: memberLevel(row.level) ?? "Read" }));
}

/** One change to a chat's members: `userId` to hold `level` on `chatId`, or to leave it (`null`). */
export interface MembershipChange {
  readonly chatId: string;
  readonly userId: string;
  readonly level: AccessLevel | null;
  /** The caller leaving the chat themself: only the last-Admin rule applies. */
  readonly leaving?: boolean;
  /** Only adds: whoever is a member already stays as they are, whatever their level. */
  readonly onlyAdd?: boolean;
}

/**
 * The sharing kit's three rules for a change to a chat's members, the
 * caller's level being their membership's, or their service-wide
 * chatService grant when that is higher:
 *
 * 1. Nobody gives a level above their own (`FORBIDDEN`).
 * 2. Only an Admin changes or removes a member at or above the caller's own
 *    level (`FORBIDDEN`): a Moderate manages Read members, an Admin anyone.
 *    The kit lets equal levels change each other; a chat does not.
 * 3. The chat keeps an Admin: its last Admin member cannot be removed,
 *    demoted or leave (`CONFLICT`).
 *
 * A change that only adds (`onlyAdd`) does nothing to a member, so rules 2
 * and 3 don't ask about one.
 *
 * Reads inside the change's transaction; answers the member's level before
 * the change (`null` for none).
 */
async function checkChange(
  principal: Principal,
  tx: TrackedTransaction<PrismaClient>,
  change: MembershipChange,
): Promise<AccessLevel | null> {
  const { chatId, userId, level } = change;
  // the caller's membership and the member's: two rows at most
  const rows = await tx.chatMember.findMany({
    where: { chatId, userId: { in: [...new Set([principal.userId, userId])] } },
    select: { userId: true, level: true },
    take: 2,
  });
  const levels = new Map(rows.map((row) => [row.userId, memberLevel(row.level)]));
  const levelOf = (id: string): AccessLevel | null => levels.get(id) ?? null;
  const before = levelOf(userId);
  if (change.leaving !== true) {
    const own = higherLevel(
      levelOf(principal.userId),
      serviceGrant(principal, "chatService") ?? null,
    );
    // a caller without a level changes nothing (the methods' access lets none in)
    if (own === null || (level !== null && !meetsLevel(own, level))) {
      throw new QuickdrawError("FORBIDDEN", "Nobody may give a level above their own on a chat");
    }
    if (change.onlyAdd === true) return before;
    if (before !== null && own !== "Admin" && meetsLevel(before, own)) {
      throw new QuickdrawError(
        "FORBIDDEN",
        "Only an Admin may change or remove a member at or above their own level",
      );
    }
  }
  if (before === "Admin" && level !== "Admin") {
    const anotherAdmin = await tx.chatMember.findFirst({
      where: { chatId, level: "Admin", userId: { not: userId } },
      select: { id: true },
    });
    if (anotherAdmin === null) {
      throw new QuickdrawError(
        "CONFLICT",
        "That user is the chat's last Admin; make another member Admin first",
      );
    }
  }
  return before;
}

/** Prisma's write conflict under SERIALIZABLE isolation (as the sharing kit tells it). */
function isWriteConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("code" in error && error.code === "P2034") return true;
  const cause: unknown = error.cause;
  return (
    error.name === "DriverAdapterError" &&
    typeof cause === "object" &&
    cause !== null &&
    "kind" in cause &&
    cause.kind === "TransactionWriteConflict"
  );
}

/** Prisma's foreign-key failure: the user (or the chat) does not exist. */
export function isForeignKeyFailure(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2003";
}

/**
 * Adds a member, counting them on the chat (`Chat.memberCount`), in the
 * caller's transaction: through the tracked client, so the lists holding
 * the chat get the new count.
 */
async function addMember(
  tx: TrackedTransaction<PrismaClient>,
  chatId: string,
  userId: string,
  level: AccessLevel,
): Promise<void> {
  await tx.chatMember.create({ data: { chatId, userId, level }, select: { id: true } });
  await tx.chat.update({
    where: { id: chatId },
    data: { memberCount: { increment: 1 } },
    select: { id: true },
  });
}

/** Removes a member and counts them out of the chat, in the caller's transaction. */
async function removeMember(
  tx: TrackedTransaction<PrismaClient>,
  chatId: string,
  userId: string,
): Promise<void> {
  await tx.chatMember.delete({
    where: { chatId_userId: { chatId, userId } },
    select: { id: true },
  });
  await tx.chat.update({
    where: { id: chatId },
    data: { memberCount: { decrement: 1 } },
    select: { id: true },
  });
}

/**
 * Deletes chats' messages and memberships, for a delete of the chats that
 * follows in the same transaction: the database would cascade them
 * untracked, and a socket holding one of the messages would never hear it
 * is gone. It leaves each chat's `memberCount`, which goes with the chat.
 */
export async function deleteChatRows(
  tx: TrackedTransaction<PrismaClient>,
  chatIds: readonly string[],
): Promise<void> {
  if (chatIds.length === 0) return;
  await tx.message.deleteMany({ where: { chatId: { in: [...chatIds] } } });
  await tx.chatMember.deleteMany({ where: { chatId: { in: [...chatIds] } } });
}

/**
 * Makes one change to a chat's members, under the sharing kit's rules
 * (`checkChange`), in a SERIALIZABLE transaction: two changes at once
 * cannot both pass the rules (two last Admins leaving together). Answers
 * whether it wrote anything: a member set to the level they hold is left
 * as they are, and so is any member when the change only adds (`onlyAdd`). Removing (or leaving as) a non-member is `NOT_FOUND`, as is
 * inviting an unknown user.
 */
export async function changeMembership(
  principal: Principal,
  db: Db,
  change: MembershipChange,
): Promise<boolean> {
  const { chatId, userId, level } = change;
  try {
    return await db.$transaction(
      async (tx) => {
        const before = await checkChange(principal, tx, change);
        if (level === null && before === null) {
          throw new QuickdrawError("NOT_FOUND", "That user is not a member of this chat");
        }
        if (level === before || (change.onlyAdd === true && before !== null)) return false;
        if (level === null) {
          await removeMember(tx, chatId, userId);
        } else if (before === null) {
          await addMember(tx, chatId, userId, level);
        } else {
          await tx.chatMember.update({
            where: { chatId_userId: { chatId, userId } },
            data: { level },
            select: { id: true },
          });
        }
        return true;
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (isWriteConflict(error)) {
      throw new QuickdrawError(
        "CONFLICT",
        "Another change to this chat's members ran at the same time; try again",
      );
    }
    if (isForeignKeyFailure(error)) {
      throw new QuickdrawError("NOT_FOUND", "No such user");
    }
    throw error;
  }
}

// ── quickdraw-game:start ──
/** Prisma's unique-constraint violation: the membership exists already. */
function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2002";
}

/**
 * Makes `userId` a member of the chat at `level` when they are not one yet,
 * and writes nothing when they are: a join a page repeats on every load or
 * reconnect (the game's world chat) changes nothing the second time. Answers
 * whether it added them. No rules apply: the caller's method decides who may
 * join which chat.
 */
export async function joinChat(
  db: Db,
  chatId: string,
  userId: string,
  level: AccessLevel,
): Promise<boolean> {
  const existing = await db.chatMember.findUnique({
    where: { chatId_userId: { chatId, userId } },
    select: { id: true },
  });
  if (existing !== null) return false;
  try {
    // the membership and the chat's count, together
    await db.$transaction(async (tx) => {
      await addMember(tx, chatId, userId, level);
    });
    return true;
  } catch (error) {
    // another socket of the user joined them first (the page and the game
    // client watch the world at once)
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}
// ── quickdraw-game:end ──
