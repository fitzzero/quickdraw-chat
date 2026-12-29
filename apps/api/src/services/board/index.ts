import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { admin, type BaseContext, crud, custom, jsonAcl } from "@fitzzero/quickdraw-core/server";
import { wrongHand, wrongSent } from "@fitzzero/quickdraw-ui/board";
import { AGENT, boardContract, boardOfRoom, boardRoom } from "@project/shared";
import {
  isStillWelcome,
  listBoardKeys,
  newBoardKey,
  takeBoardKeyBack,
} from "../../auth/board-keys.js";
import { type AppPrincipal, qd } from "../../quickdraw.js";
import { type Agents, knownFrom, NOTHING_YET, type Visitor } from "./agents.js";
import { type Db, notEntered, type OpenBoard } from "./open-board.js";
import { addressOf, boards } from "./rooms.js";
import { leaveBoard, shares } from "./shares.js";
import { ABOUT_BOARDS, calledBy } from "./whose.js";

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

const screens = admin.handlers(boardContract, { displayName: "Boards" });

/** Refuses what no drawing can have. The contract knows only the frame, quickdraw-ui what's in it. */
function refuse(why: string | undefined): void {
  if (why !== undefined) throw new QuickdrawError("VALIDATION", why);
}

/** Who somebody is to the others at a board. An agent is named after the person it works for. */
function whoIs({ userId, kind }: AppPrincipal, person: string | null | undefined) {
  // Here as well, since a name from Google, Discord or GitHub never came through the contract
  const name = calledBy(person);
  if (kind === "user") return { id: userId, name };
  return { id: userId, name: `${name}'s agent`, isAgent: true as const };
}

/** A call of an agent. */
type Call = Pick<BaseContext, "access" | "signal"> & { readonly principal: AppPrincipal };

/** An open board. A server that stops has none any more. */
function boardAt(id: string): OpenBoard {
  const board = boards().at(id);
  if (board !== undefined) return board;
  throw new QuickdrawError("CONFLICT", "The server stops. It may be back in a moment");
}

/** An agent comes to a board: who it is there, and what the board is called. */
async function comes(id: string, agent: string, { principal, access }: Call, db: Db) {
  const [user, { title }, canDraw] = await Promise.all([
    db.user.findUnique({ where: { id: principal.userId }, select: { name: true } }),
    db.board.findUniqueOrThrow({ where: { id }, select: { title: true } }),
    access.can(boardContract, id, "Moderate"),
    boards().load(id, principal.userId),
  ]);
  // With its person in its name, nobody can take the one of somebody else's
  const name = `${AGENT}${principal.userId}:${agent}`;
  const person = calledBy(user?.name);
  const { key } = principal.claims ?? {};
  const visitor: Visitor = {
    name,
    who: whoIs(principal, person),
    ...{ person, canDraw },
    key: typeof key === "string" ? key : undefined,
  };
  return { board: boardAt(id), title, visitor };
}

/** After a wait, somebody may have taken an agent's key back, or changed its person's level. */
async function askAgain(id: string, level: "Read" | "Moderate", call: Call, db: Db): Promise<void> {
  if (!(await isStillWelcome(call.principal, db))) {
    throw new QuickdrawError("UNAUTHENTICATED", "This key was taken back");
  }
  if (!(await call.access.can(boardContract, id, level))) {
    throw new QuickdrawError("FORBIDDEN", "You may not do that here any more");
  }
}

/** What an agent hears of a board. Above that stands what it's for. */
const heard = <Told extends { readonly says: string }>(told: Told): Told =>
  told.says === "" ? told : { ...told, says: `${ABOUT_BOARDS}\n${told.says}` };

/** An agent draws or asks, once the server has time for its person again. */
async function draws<Told extends { readonly says: string }>(
  { id, agent }: { readonly id: string; readonly agent: string },
  call: Call,
  db: Db,
  draw: (agents: Agents, visitor: Visitor) => Told,
): Promise<Told> {
  const { visitor } = await comes(id, agent, call, db);
  return boards().inTurn(
    call,
    () => heard(draw(boardAt(id).agents, visitor)),
    () => askAgain(id, "Moderate", call, db),
  );
}

/** Only an agent may call these, */
const forAgents = { kinds: ["agent", "board-agent"] } as const;
/** and these no agent, or one could make itself another key. */
const forPeople = { kinds: ["user"] } as const;

/**
 * Boards: drawings that people and agents change together. A board has the
 * rights of a document, and the row's policy decides all of them: whoever may
 * read it hears its strokes and hands, whoever may change it draws. No grant on
 * the service but Admin opens somebody's board.
 *
 * What is drawn lives in the open boards of the server (`rooms.ts`), and
 * quickdraw-ui knows what it means. An agent has the level of the person it
 * works for, but can neither share a board nor delete one (`kinds: ["user"]`).
 * It comes with a key (`auth/board-keys.ts`), and reads and writes text
 * (`agents.ts`).
 */
export const boardService = qd.defineService(boardContract, {
  model: "board",
  access: jsonAcl("acl", { owner: "ownerId" }),
  // the only service that a key for boards opens
  kinds: ["user", "agent", "board-agent"],
  // a key is a session, and has a name beside it (auth/board-keys.ts)
  writes: ["session", "boardKey", "boardThread", "boardWord", "boardPin"],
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
          boards().load(input.id, principal.userId),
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
    make: {
      ...forAgents,
      access: "authenticated",
      handler: async ({ input: { title }, ctx, db }) => {
        const data = { title, ownerId: ctx.principal.userId, acl: [] };
        const { id } = await db.board.create({ data, select: { id: true } });
        return { id, address: addressOf(id), at: NOTHING_YET };
      },
    },
    read: {
      ...forAgents,
      access: { entry: "Read" },
      handler: async ({ input: { id, agent, at, last, page }, ctx, db }) => {
        const { board, title, visitor } = await comes(id, agent, ctx, db);
        return heard(board.agents.read(visitor, title, knownFrom(at, last), page));
      },
    },
    change: {
      ...forAgents,
      access: { entry: "Moderate" },
      handler: ({ input, ctx, db }) =>
        draws(input, ctx, db, (agents, visitor) => agents.change(visitor, input.lines, input.at)),
    },
    undo: {
      ...forAgents,
      access: { entry: "Moderate" },
      handler: ({ input, ctx, db }) =>
        draws(input, ctx, db, (agents, visitor) => agents.undo(visitor, input.at)),
    },
    point: {
      ...forAgents,
      access: { entry: "Read" },
      handler: async ({ input: { id, agent, at, box }, ctx, db }) => {
        const { board, visitor } = await comes(id, agent, ctx, db);
        return heard(board.agents.point(visitor, box, at));
      },
    },
    // Whoever may only look can talk as well, and so can their agent
    speak: {
      ...forAgents,
      access: { entry: "Read" },
      handler: async ({ input: { id, agent, at, ...speech }, ctx, db }) => {
        const { board, visitor } = await comes(id, agent, ctx, db);
        return heard(await board.agents.say(visitor, speech, at));
      },
    },
    ask: {
      ...forAgents,
      access: { entry: "Read" },
      handler: async ({ input: { id, agent, at, question, ...speech }, ctx, db }) => {
        const { board, visitor } = await comes(id, agent, ctx, db);
        const asked = { ...speech, says: question, asks: true } as const;
        return heard(await board.agents.say(visitor, asked, at));
      },
    },
    answer: {
      ...forAgents,
      access: { entry: "Read" },
      handler: async ({ input: { id, agent, at, answer }, ctx, db }) => {
        const { board, visitor } = await comes(id, agent, ctx, db);
        return heard(await board.agents.answer(visitor, answer, at));
      },
    },
    wait: {
      ...forAgents,
      access: { entry: "Read" },
      // it answers after 50 seconds by itself
      timeoutMs: 60_000,
      handler: async ({ input: { id, agent, at, last }, ctx, db }) => {
        const { board, title, visitor } = await comes(id, agent, ctx, db);
        const told = await board.agents.wait(visitor, {
          title,
          at: knownFrom(at, last),
          signal: ctx.signal,
          askAgain: () => askAgain(id, "Read", ctx, db),
        });
        return heard(told);
      },
    },
    say: {
      ...forPeople,
      access: { entry: "Read" },
      handler: async ({ input: { id, word }, ctx, db }) => {
        const [board, user] = await Promise.all([
          boards().load(id, ctx.principal.userId),
          db.user.findUnique({ where: { id: ctx.principal.userId }, select: { name: true } }),
        ]);
        const { says, ...others } = word;
        const by = whoIs(ctx.principal, user?.name);
        // also when the server stops, since a word is stored before it's answered
        await board.talk.say({ ...others, by, says: [says] });
        return {};
      },
    },
    words: {
      ...forPeople,
      access: { entry: "Read" },
      handler: async ({ input: { id, thread } }) => ({ words: await boards().words(id, thread) }),
    },
    changeThread: {
      ...forPeople,
      // whoever may draw, and whoever has begun it
      access: custom(async ({ access, principal }, { id, thread }) => {
        if (await access.can(boardContract, id, "Moderate")) return true;
        if (!(await access.can(boardContract, id, "Read"))) return false;
        return (
          (await boards().load(id, principal.userId)).talk.beganBy(thread) === principal.userId
        );
      }),
      // the form asks for their level on this board
      rowless: true,
      handler: async ({ input: { id, thread, ...to }, ctx }) => {
        await boards().load(id, ctx.principal.userId);
        await boardAt(id).talk.change(thread, to);
        return {};
      },
    },
    keys: {
      ...forPeople,
      access: "authenticated",
      handler: ({ ctx, db }) => listBoardKeys(ctx.principal.userId, db),
    },
    makeKey: {
      ...forPeople,
      access: "authenticated",
      handler: ({ input: { name }, ctx, db }) =>
        newBoardKey({ userId: ctx.principal.userId, name }, db),
    },
    takeKeyBack: {
      ...forPeople,
      access: "authenticated",
      handler: async ({ input, ctx, db }) => {
        const { userId } = ctx.principal;
        await takeBoardKeyBack({ userId, id: input.key }, db);
        boards().sendAway(userId, input.key);
        return {};
      },
    },
    ...shares,
    leave: {
      ...forPeople,
      access: { entry: "Read" },
      handler: async (call) => {
        await leaveBoard(call);
        return {};
      },
    },
    knock: {
      ...forPeople,
      access: "authenticated",
      // they have no level there, and don't learn whether anybody has one
      rowless: true,
      handler: async ({ input: { id }, ctx, db }) => {
        const { userId } = ctx.principal;
        const { doors } = boards();
        doors.count(userId);
        const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
        doors.knock(id, whoIs(ctx.principal, user?.name), ctx.rooms);
        return {};
      },
    },
    turnAway: {
      ...forPeople,
      access: { entry: "Admin" },
      handler: ({ input: { id, userId } }) => {
        boards().doors.turnAway(id, userId);
        return {};
      },
    },
    ...screens,
    adminDelete: { ...screens.adminDelete, kinds: ["user"] },
  },
  streams: {
    strokes: {
      // An open board answers in this tick, so no stroke arrives twice. One that has to be read
      // first may see strokes meanwhile, which the page then skips by their number
      seed: async (id, { principal }) => [
        (boards().at(id) ?? (await boards().load(id, principal?.userId))).start(),
      ],
      // the server made them itself: checked in development and tests, not in production
      validate: "development",
    },
    hands: {
      seed: (id) => boards().at(id)?.hands() ?? [],
      validate: "development",
    },
    threads: {
      seed: async (id, { principal }) =>
        (boards().at(id) ?? (await boards().load(id, principal?.userId))).talk.threads(),
      validate: "development",
    },
    knocks: {
      seed: (id, { principal }) => {
        // quickdraw-5.0 finding: a stream can't say which kinds of principal it's for
        if (principal?.kind !== "user") {
          throw new QuickdrawError("FORBIDDEN", "Only a person lets somebody in");
        }
        return [{ people: boards().doors.at(id) }];
      },
    },
  },
  channels: {
    hand: ({ id, page, hand }, ctx) => {
      refuse(wrongHand(hand));
      boards().at(id)?.hand(ctx.socketId, page, hand);
    },
  },
  // A socket goes, or loses its rights: its pages let go of what they hold. And whoever
  // has closed their last page at a door isn't there any more
  onRoomLeave: async ({ socketId, rooms }) => {
    await Promise.all(
      rooms.map(async ({ room, last }) => {
        const id = boardOfRoom(room);
        if (id !== undefined) await boards().at(id)?.leave(socketId);
        if (last) boards().doors.leaveRoom(room);
      }),
    );
  },
});
