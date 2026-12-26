import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { admin, crud, jsonAcl, sharing } from "@fitzzero/quickdraw-core/server";
import { wrongHand, wrongSent } from "@fitzzero/quickdraw-ui/board";
import { boardContract, boardOfRoom, boardRoom } from "@project/shared";
import { type AppPrincipal, qd } from "../../quickdraw.js";
import { notEntered } from "./open-board.js";
import { boards } from "./rooms.js";

/** The read/write kit, on a board's row. What is drawn on it goes by `enter` and `stroke`. */
const rows = crud.handlers(boardContract, {
  access: {
    get: { entry: "Read" },
    update: { entry: "Moderate" },
    delete: { entry: "Admin" },
    // any signed-in user makes boards of their own, and lists those they may see
    create: "authenticated",
    list: "authenticated",
  },
  // the caller owns what they create; the access list starts empty
  prepare: ({ title }, ctx) => ({ title, ownerId: ctx.principal.userId, acl: [] }),
});

/** The sharing kit, on the list the policy reads. What it changes counts at once, on the board too. */
const shares = sharing.handlers(boardContract, {
  onChange: async ({ id, userId, after }) => {
    boards()
      .at(id)
      ?.allow(userId, after === "Moderate" || after === "Admin");
    if (after === null) await qd.rooms.leave(boardRoom(id), { userId });
  },
});

const screens = admin.handlers(boardContract, { displayName: "Boards" });

/** Refuses what no drawing can have. The contract knows only the frame, quickdraw-ui what's in it. */
function refuse(why: string | undefined): void {
  if (why !== undefined) throw new QuickdrawError("VALIDATION", why);
}

/** Who somebody is to the others at a board. */
function whoIs({ userId, kind }: AppPrincipal, name: string | null | undefined) {
  return {
    id: userId,
    name: name ?? "Someone",
    ...(kind === "agent" && { isAgent: true as const }),
  };
}

/**
 * Boards: drawings that people and agents change together. A board has the
 * rights of a document, and the row's policy decides all of them: whoever may
 * read it hears its strokes and hands, whoever may change it draws. No grant on
 * the service but Admin opens somebody's board.
 *
 * What is drawn lives in the open boards of the server (`rooms.ts`), and
 * quickdraw-ui knows what it means. An agent has the level of the person it
 * works for, but can neither share a board nor delete one (`kinds: ["user"]`).
 */
export const boardService = qd.defineService(boardContract, {
  model: "board",
  access: jsonAcl("acl", { owner: "ownerId" }),
  methods: {
    ...rows,
    delete: { ...rows.delete, kinds: ["user"] },
    enter: {
      access: { entry: "Read" },
      handler: async ({ input, ctx, db }) => {
        const { socketId, principal } = ctx;
        if (socketId === undefined) {
          throw new QuickdrawError("VALIDATION", "Enter a board over a socket");
        }
        const [board, user] = await Promise.all([
          boards().load(input.id),
          db.user.findUnique({ where: { id: principal.userId }, select: { name: true } }),
        ]);
        const canDraw = await ctx.access.can(boardContract, input.id, "Moderate");
        const me = whoIs(principal, user?.name);
        board.enter(input.page, { socketId, who: me, canDraw });
        // false for a socket that has gone meanwhile, whose leaving nobody would hear
        if (!ctx.rooms.join(boardRoom(input.id))) await board.leave(socketId);
        return { me, canDraw };
      },
    },
    stroke: {
      access: { entry: "Moderate" },
      handler: ({ input: { id, sent }, ctx }) => {
        refuse(wrongSent(sent));
        return boards().inTurn(ctx, () => {
          // open, since the page has entered it
          const board = boards().at(id) ?? notEntered();
          return board.draw(ctx.socketId, sent);
        });
      },
    },
    ...shares,
    share: { ...shares.share, kinds: ["user"] },
    unshare: { ...shares.unshare, kinds: ["user"] },
    setLevel: { ...shares.setLevel, kinds: ["user"] },
    ...screens,
    adminDelete: { ...screens.adminDelete, kinds: ["user"] },
  },
  streams: {
    strokes: {
      // An open board answers in this tick, so no stroke arrives twice. One that has to be read
      // first may see strokes meanwhile, which the page then skips by their number
      seed: async (id) => [(boards().at(id) ?? (await boards().load(id))).start()],
      // the server made them itself: checked in development and tests, not in production
      validate: "development",
    },
    hands: {
      seed: (id) => boards().at(id)?.hands() ?? [],
      validate: "development",
    },
  },
  channels: {
    hand: ({ id, page, hand }, ctx) => {
      refuse(wrongHand(hand));
      boards().at(id)?.hand(ctx.socketId, page, hand);
    },
  },
  // A socket goes, or loses its rights: its pages let go of what they hold
  onRoomLeave: async ({ socketId, rooms }) => {
    await Promise.all(
      rooms.map(async ({ room }) => {
        const id = boardOfRoom(room);
        if (id !== undefined) await boards().at(id)?.leave(socketId);
      }),
    );
  },
});
