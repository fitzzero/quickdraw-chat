/**
 * Who may come to a board. quickdraw's sharing kit changes the list that the board's
 * policy reads. This adds what it can't know: how somebody is found by their name,
 * and who has to hear of a change at once.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type KitContext,
  type KitHandler,
  type KitHandlerArgs,
  sharing,
  type SharingChange,
  type SharingUserLookup,
} from "@fitzzero/quickdraw-core/server";
import { boardContract, boardRoom } from "@project/shared";
import { type AppPrincipal, qd } from "../../quickdraw.js";
import type { Db } from "./open-board.js";
import { boards } from "./rooms.js";

/**
 * Who is called like this. A phone begins every sentence with a capital letter, so
 * that's no reason not to find somebody.
 */
async function whoIsCalled(name: string, db: Pick<Db, "user">): Promise<string | undefined> {
  const select = { id: true };
  const [one, alike] = await Promise.all([
    db.user.findUnique({ where: { name }, select }),
    // It's compared as a pattern, in which these three would stand for something else
    db.user.findMany({
      where: { name: { equals: name.replaceAll(/[%_\\]/g, "\\$&"), mode: "insensitive" } },
      select,
      take: 2,
    }),
  ]);
  return (one ?? (alike.length === 1 ? alike[0] : undefined))?.id;
}

/**
 * By the call's context: what has to happen once the change is stored. The kit starts over when
 * somebody else writes the row in the same moment, so the last try's word counts.
 */
const afterwards = new WeakMap<object, (isStored: boolean) => Promise<void>>();

/** What the kit changes counts at once, on the open board too. */
const hooks = {
  // Anybody can make a board. So nobody is found by an email address here, or
  // everybody could find out who has an account.
  resolveUser: async ({ name }: SharingUserLookup, { principal }: KitContext, db: Db) => {
    const id = name === undefined ? undefined : await whoIsCalled(name, db);
    if (id !== undefined && id === principal?.userId) {
      throw new QuickdrawError("CONFLICT", "That's you");
    }
    return id ?? null;
  },
  // It runs before the change is stored, and once for each try. So nothing outside the database happens in here
  onChange: ({ kind, id, userId, before, after }: SharingChange, ctx: KitContext) => {
    // Two people answer the same knock, or somebody types the name of an admin. That lowers nobody
    if (kind === "share" && before !== null) {
      throw new QuickdrawError("CONFLICT", "They are on this board already");
    }
    const canDraw = after === "Moderate" || after === "Admin";
    afterwards.set(ctx, async (isStored) => {
      const board = boards().at(id);
      if (isStored || !canDraw) board?.allow(userId, canDraw);
      if (after === null) {
        board?.agents.sendAway(userId);
        await qd.rooms.leave(boardRoom(id), { userId });
      } else if (isStored) {
        // Whoever is at the closed door comes in when they hear this
        qd.rooms.emitToUser(userId, boardContract, "level", { id, canDraw });
        boards().doors.leave(id, userId);
      }
    });
  },
};
const kit = sharing.handlers(boardContract, hooks);
/** The same for one's own place on the list, for which nobody has to be an admin. */
const own = sharing.handlers(boardContract, { ...hooks, access: { unshare: { entry: "Read" } } });

/** Changes the list, and then what is in memory. */
async function change<Answer>(
  method: { readonly handler: (call: KitHandlerArgs<Db>) => Answer },
  call: KitHandlerArgs<Db>,
): Promise<Awaited<Answer>> {
  try {
    const answer = await method.handler(call);
    await afterwards.get(call.ctx)?.(true);
    return answer;
  } catch (error) {
    // Nobody knows whether it's stored. Then nobody gets a right, but whoever was to lose one does:
    // if the list still has them, they can come back
    if (error instanceof QuickdrawError && error.code === "TIMEOUT") {
      await afterwards.get(call.ctx)?.(false);
    }
    throw error;
  }
}

/** A method of the kit, for people only. */
function byPeople<Access>(method: { readonly access: Access; readonly handler: KitHandler<Db> }) {
  return {
    access: method.access,
    kinds: ["user"] as const,
    handler: (call: KitHandlerArgs<Db>) => change(method, call),
  };
}

/** Somebody goes. Their pages and agents hear it as if they had been taken off. */
export async function leaveBoard({
  input: { id },
  ctx,
  db,
}: {
  readonly input: { readonly id: string };
  readonly ctx: KitHandlerArgs["ctx"] & { readonly principal: AppPrincipal };
  readonly db: Db;
}): Promise<void> {
  const { userId } = ctx.principal;
  const board = await db.board.findUnique({ where: { id }, select: { ownerId: true } });
  if (board?.ownerId === userId) {
    throw new QuickdrawError("CONFLICT", "It's yours. You can only delete it");
  }
  await change(own.unshare, { input: { id, userId }, ctx, db });
}

export const shares = {
  share: byPeople(kit.share),
  shareByName: byPeople(kit.shareByName),
  unshare: byPeople(kit.unshare),
  setLevel: byPeople(kit.setLevel),
  listShares: kit.listShares,
};
