import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { admin, crud, jsonAcl, sharing } from "@fitzzero/quickdraw-core/server";
import { wrongHand, wrongSent } from "@fitzzero/quickdraw-ui/board";
import { AGENT, boardContract, boardOfRoom, boardRoom } from "@project/shared";
import { isStillWelcome } from "../../auth/board-keys.js";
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

/** Who somebody is to the others at a board. An agent is named after the person it works for. */
function whoIs({ userId, kind }: AppPrincipal, person: string | null | undefined) {
  const name = person ?? "Someone";
  if (kind === "user") return { id: userId, name };
  return { id: userId, name: `${name}'s agent`, isAgent: true as const };
}

/** The name of an agent among the pages at a board. Nobody can take the one of somebody else's. */
const nameOf = ({ userId }: AppPrincipal, agent: string): string => `${AGENT}${userId}:${agent}`;

/**
 * Boards: drawings that people and agents change together. A board has the
 * rights of a document, and the row's policy decides all of them: whoever may
 * read it hears its strokes and hands, whoever may change it draws. No grant on
 * the service but Admin opens somebody's board.
 *
 * What is drawn lives in the open boards of the server (`rooms.ts`), and
 * quickdraw-ui knows what it means. An agent has the level of the person it
 * works for, but can neither share a board nor delete one (`kinds: ["user"]`).
 * It comes with a key (`auth/board-keys.ts`), and reads and writes text (`read`,
 * `change`).
 */
export const boardService = qd.defineService(boardContract, {
  model: "board",
  access: jsonAcl("acl", { owner: "ownerId" }),
  // the only service that a key for boards opens
  kinds: ["user", "agent", "board-agent"],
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
    read: {
      access: { entry: "Read" },
      kinds: ["agent", "board-agent"],
      handler: async ({ input: { id, agent, page }, ctx: { principal }, db }) => {
        const [board, user, row] = await Promise.all([
          boards().load(id),
          db.user.findUnique({ where: { id: principal.userId }, select: { name: true } }),
          db.board.findUniqueOrThrow({ where: { id }, select: { title: true } }),
        ]);
        const me = whoIs(principal, user?.name);
        return board.read(nameOf(principal, agent), me, row.title, page);
      },
    },
    change: {
      access: { entry: "Moderate" },
      kinds: ["agent", "board-agent"],
      handler: async ({ input: { id, agent, at, lines }, ctx, db }) => {
        const { principal } = ctx;
        const user = await db.user.findUnique({
          where: { id: principal.userId },
          select: { name: true },
        });
        const me = whoIs(principal, user?.name);
        await boards().load(id);
        const say = () => {
          const board = boards().at(id);
          if (board === undefined) throw new QuickdrawError("CONFLICT", "The server is stopping");
          return board.say(nameOf(principal, agent), me, lines, at);
        };
        return boards().inTurn(ctx, say, async () => {
          // Somebody may have taken the key back meanwhile, or changed the person's level
          const may = await ctx.access.can(boardContract, id, "Moderate");
          if (may && (await isStillWelcome(principal, db))) return;
          throw new QuickdrawError("FORBIDDEN", "You may not draw here any more");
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
