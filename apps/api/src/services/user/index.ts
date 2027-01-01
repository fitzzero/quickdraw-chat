import { admin, anyOf, everyone, owner } from "@fitzzero/quickdraw-core/server";
import type { TrackedTransaction } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import { userContract } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { createServiceLogger } from "../../utils/logger.js";
import { deleteUserRows, USER_DELETE_TIMEOUT_MS } from "./delete.js";

const logger = createServiceLogger("userService");

/** What the users service needs from the server it runs in, set by each root. */
export interface UsersOptions {
  /** Ends every open socket of a user (`server.access.disconnectUser`). */
  readonly disconnectUser: (userId: string) => unknown;
}

/**
 * The server's hooks, as module state (`configureUsers`). Until a root sets
 * them, a delete warns: the deleted user's sockets would stay open, with
 * the grants they connected with.
 */
const hooks: { disconnectUser: UsersOptions["disconnectUser"] } = {
  disconnectUser: (userId) => {
    logger.warn(
      "A deleted user's sockets stay open: this server's root never called configureUsers",
      { userId },
    );
  },
};

/** Prisma's unique-constraint violation (a name another user holds). */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

/**
 * Gives the users service the server it runs in, once that server exists:
 * a deleted user's open sockets end (each root calls it after
 * `createServer`).
 */
export function configureUsers(options: UsersOptions): void {
  hooks.disconnectUser = options.disconnectUser;
}

/**
 * The admin screens: every user, for holders of a service-wide Admin grant.
 * `grants: true` shows `serviceAccess` and writes it, single grants through
 * `adminSetGrants` and the whole set through `adminUpdate` (the hooks below
 * hear both as `adminUpdate`), for callers whose own userService grant is Admin only; the tracked write
 * refreshes the user's open sockets (the server names the column in
 * `auth.serviceAccessSource`). A delete removes the user's rows in every
 * service first, in its transaction (`deleteUserRows`), and once it
 * committed ends the user's open sockets: their sessions went with them.
 */
const userAdmin = admin.handlers(userContract, {
  displayName: "Users",
  grants: true,
  // edited by the grants editor on the user's admin page (which finds the
  // field by its `kind: "grants"`): neither a column nor a generic form field
  fieldOverrides: { serviceAccess: { showInTable: false, showInForm: false } },
  // an address an admin types is no provider's: stored unverified, it
  // matches no ADMIN_EMAILS entry and links a sign-in only to a user nobody
  // has signed in to yet, until a provider verifies it (quickdraw's
  // sign-in)
  onWrite: async ({ method, id, before, after }, _ctx, tx: TrackedTransaction<PrismaClient>) => {
    if (method === "adminUpdate" && before?.email !== after?.email) {
      await tx.user.update({
        where: { id },
        data: { emailVerified: false },
        select: { id: true },
      });
    }
  },
  prepare: async (call, _ctx, tx: TrackedTransaction<PrismaClient>) => {
    if (call.method === "adminDelete") await deleteUserRows(tx, call.id);
  },
  transaction: { timeoutMs: USER_DELETE_TIMEOUT_MS },
  onCommitted: ({ method, id }) => {
    if (method === "adminDelete") hooks.disconnectUser(id);
  },
});

/**
 * Users: each user holds Admin on their own row (`owner` on `id`), which
 * gives them their email and grants (the contract's `fields` keep both at
 * Admin), and every signed-in user reads the rest of every profile: their
 * name and image (`everyone("Read")`). Service administrators edit users
 * through the admin kit, grants included (`grants: true`); an agent acting
 * for one creates, edits and deletes no user there, though `updateUser`
 * lets it, as any service-wide Moderate grant, change a profile's name and
 * image.
 */
export const userService = qd.defineService(userContract, {
  model: "user",
  access: anyOf(owner("id"), everyone("Read")),
  // a delete removes the user's rows in the other services first
  writes: [
    "chat",
    "chatMember",
    "message",
    "document",
    "pushSubscription",
    // ── quickdraw-game:start ──
    "gameScore",
    "gameWorld",
    // ── quickdraw-game:end ──
    // ── quickdraw-experimental:start ──
    "board",
    "boardThread",
    "boardWord",
    "inputs",
    // ── quickdraw-experimental:end ──
  ],
  methods: {
    getMe: {
      // the caller's own row: names no row by id
      access: "authenticated",
      handler: ({ ctx, db }) => db.user.findUnique({ where: { id: ctx.principal.userId } }),
    },
    // quickdraw: hand-written because a taken name answers { error: "name_taken" } (the profile form shows it) where the read/write kit's update answers CONFLICT, and it answers the changed public profile rather than the entity
    updateUser: {
      // the user themself (Admin on their row) or a service-wide userService
      // Moderate grant (SERVICE_DEFAULT_ACCESS gives every signed-in user
      // Read, which is not enough)
      access: { service: "Moderate", entry: "Moderate" },
      handler: async ({ input, db }) => {
        try {
          // the public profile only: the contract's field tiers do not strip
          // a hand-written output, so `email` stays out of it
          return await db.user.update({
            where: { id: input.id },
            data: { name: input.data.name, image: input.data.image },
            select: { id: true, name: true, image: true },
          });
        } catch (error) {
          // User.name is unique — surface collisions as a typed result
          // (mirrors chatService.inviteByName's { error } pattern)
          if (isUniqueViolation(error)) {
            return { error: "name_taken" as const };
          }
          throw error;
        }
      },
    },
    ...userAdmin,
    // people only, as deleting a chat: an agent acting for a service-wide
    // Admin creates, edits (grants included) and deletes no user here
    adminCreate: { ...userAdmin.adminCreate, kinds: ["user"] },
    adminUpdate: { ...userAdmin.adminUpdate, kinds: ["user"] },
    adminDelete: { ...userAdmin.adminDelete, kinds: ["user"] },
    adminSetGrants: { ...userAdmin.adminSetGrants, kinds: ["user"] },
  },
});
