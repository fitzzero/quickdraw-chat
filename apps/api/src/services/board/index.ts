import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { admin, crud, custom, jsonAcl } from "@fitzzero/quickdraw-core/server";
import { wrongSent } from "@fitzzero/quickdraw-ui/board";
import { boardContract, boardOfRoom, boardRoom } from "@project/shared";
import { listBoardKeys, newBoardKey, takeBoardKeyBack } from "./keys.js";
import { qd } from "../../quickdraw.js";
import { knownFrom, NOTHING_YET } from "./agents.js";
import {
  askAgain,
  boardAt,
  comes,
  draws,
  heard,
  openFor,
  pageBoard,
  says,
  stillMay,
  whoIs,
} from "./callers.js";
import { addressOf, boards, createBoards } from "./rooms.js";
import { leaveBoard, shares } from "./shares.js";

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
 * It comes with a key (`keys.ts`), and reads and writes text
 * (`agents.ts`).
 */
export const boardService = qd.defineService(boardContract, {
  model: "board",
  access: jsonAcl("acl", { owner: "ownerId" }),
  // the only service that a key for boards opens
  kinds: ["user", "agent", "board-agent"],
  // a key is a session, and has a name beside it (keys.ts)
  writes: ["session", "boardKey", "boardThread", "boardWord", "boardPin"],
  // The boards that somebody is at, in memory, as long as the server runs. When it
  // closes, that ends first: it frees every call that waits at a board, and whatever
  // was drawn is stored while the database is still there
  onStart: ({ db }) => {
    const open = createBoards(db);
    return () => open.close();
  },
  // Whoever signs out everywhere, or is deleted, takes the keys of their agents
  // back, too. One session that ends has nothing to do with them
  onDisconnectUser: ({ userId, sessionId }) => {
    if (sessionId === undefined) boards().sendAway(userId);
  },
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
        const name = await boards().nameOf(principal.userId);
        const by = { principal, signal: ctx.signal, isBack: input.at !== undefined };
        await boards().load(input.id, by, () => askAgain(input.id, "Read", ctx, db));
        const canDraw = await ctx.access.can(boardContract, input.id, "Moderate");
        const me = whoIs(principal, name);
        const board = pageBoard(input.id);
        board.enter(input.page, { socketId, who: me, canDraw });
        // false for a socket that has gone meanwhile, whose leaving nobody would hear
        if (!ctx.rooms.join(boardRoom(input.id))) await board.leave(socketId, true);
        return { me, canDraw };
      },
    },
    stroke: {
      access: { entry: "Moderate" },
      handler: async ({ input: { id, sent }, ctx }) => {
        refuse(wrongSent(sent));
        // open, since the page has entered it
        const look = (): Promise<void> => pageBoard(id).lookAfterRest();
        await look();
        refuse(pageBoard(id).wrongBack(sent));
        const draw = () => pageBoard(id).draw(ctx.socketId, sent);
        return boards().inTurn(ctx, draw, look, JSON.stringify(sent).length);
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
      handler: ({ input: { id, agent, at, ...speech }, ctx, db }) =>
        says({ id, agent }, ctx, db, (agents, visitor) => agents.say(visitor, speech, at)),
    },
    ask: {
      ...forAgents,
      access: { entry: "Read" },
      handler: ({ input: { id, agent, at, question, ...speech }, ctx, db }) => {
        const asked = { ...speech, says: question, asks: true } as const;
        return says({ id, agent }, ctx, db, (agents, visitor) => agents.say(visitor, asked, at));
      },
    },
    answer: {
      ...forAgents,
      access: { entry: "Read" },
      handler: ({ input: { id, agent, at, answer }, ctx, db }) =>
        says({ id, agent }, ctx, db, (agents, visitor) => agents.answer(visitor, answer, at)),
    },
    wait: {
      ...forAgents,
      access: { entry: "Read" },
      // it answers after 50 seconds by itself, and until then the log has nothing to say about it
      timeoutMs: 60_000,
      slowMs: 55_000,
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
        const again = (): Promise<void> => askAgain(id, "Read", ctx, db);
        const by = whoIs(ctx.principal, await boards().nameOf(ctx.principal.userId));
        const board = await boards().load(id, ctx, again);
        const { says: text, ...others } = word;
        // also when the server stops, since a word is stored before it's answered
        const say = () => board.talk.say({ ...others, by, says: [text] });
        await boards().say(ctx, say, again);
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
      access: custom(async (ctx, { id, thread }) => {
        const { access, principal } = ctx;
        if (await access.can(boardContract, id, "Moderate")) return true;
        if (!(await access.can(boardContract, id, "Read"))) return false;
        await boards().opens(id, ctx, () => stillMay(id, "Read", ctx));
        return boardAt(id).talk.beganBy(thread) === principal.userId;
      }),
      // the form asks for their level on this board
      rowless: true,
      handler: async ({ input: { id, thread, ...to }, ctx, db }) => {
        await boards().opens(id, ctx, () => askAgain(id, "Read", ctx, db));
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
      seed: async (id, ctx) => [(boards().at(id) ?? (await openFor(id, ctx.principal))).first()],
      // the server made them itself: checked in development and tests, not in production
      validate: "development",
    },
    hands: {
      seed: (id) => boards().at(id)?.hands() ?? [],
      validate: "development",
    },
    threads: {
      seed: async (id, ctx) =>
        (boards().at(id) ?? (await openFor(id, ctx.principal))).talk.threads(),
      validate: "development",
    },
    // Only a person lets somebody in
    knocks: { ...forPeople, seed: (id) => [{ people: boards().doors.at(id) }] },
  },
  channels: {
    hand: ({ id, page, hand }, ctx) => {
      boards().at(id)?.hand(ctx.socketId, page, hand);
    },
  },
  // A socket goes, or loses its rights: its pages let go of what they hold. And whoever
  // has closed their last page at a door isn't there any more
  onRoomLeave: async ({ socketId, rooms, reason }) => {
    await Promise.all(
      rooms.map(async ({ room, last }) => {
        const id = boardOfRoom(room);
        if (id !== undefined)
          await boards()
            .at(id)
            ?.leave(socketId, reason === "disconnect");
        if (last) boards().doors.leaveRoom(room);
      }),
    );
  },
});
