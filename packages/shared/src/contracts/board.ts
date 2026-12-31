// The contract of boardService: drawings of an app that people and agents
// change together, live. What is in a stroke, a hand or a drawing, only
// quickdraw-ui says (`@fitzzero/quickdraw-ui/board`). Here they have its types
// and a limit. Who may do what is decided as for documents, by one policy on
// the service (`jsonAcl("acl", { owner: "ownerId" })`).

import { admin, crud, defineContract, mutation, query, sharing } from "@fitzzero/quickdraw-core";
import type {
  Answer,
  Hand,
  Newer,
  Sent,
  Start,
  Stroke,
  Thread,
  Who,
  Word,
} from "@fitzzero/quickdraw-ui/board";
import { z } from "zod";
import { aceSchema, isoDateSchema } from "./helpers.js";

/** The most letters in one stroke, as JSON. */
const LONGEST_STROKE = 100_000;
/**
 * One that takes another one back can have more: so many bytes. All that is gone comes back with it, such
 * as a page with 2,000 boxes. But a connection breaks off at a message of 1 MB.
 */
const LARGEST_UNDO = 990_000;
/** The same for a hand, which is sent up to 20 times a second. */
const LONGEST_HAND = 10_000;
/** The most letters that a person says in one go, and an agent, which should rather draw. */
const [LONGEST_WORD, LONGEST_OF_AGENT] = [2_000, 600];
/** The most boxes that somebody points at in one go. */
const MOST_PINS = 20;

const ROOM = "board:";

/** The app room of a board: the sockets of the pages that entered it. */
export function boardRoom(id: string): string {
  return `${ROOM}${id}`;
}

/** The board whose room this is, or undefined for any other room. */
export function boardOfRoom(room: string): string | undefined {
  return room.startsWith(ROOM) ? room.slice(ROOM.length) : undefined;
}

/**
 * Stands in the error (CONFLICT) of whoever has to wait, because the open boards have all the memory that
 * the server gives them. Nothing is lost then, and the same call goes through once others have closed one.
 */
export const NO_ROOM = { hasNoRoom: true } as const;
/**
 * The same, but only because too many of their own strokes wait already. Those go out by themselves, so it
 * doesn't help to close a board. An older page reads only the first part, and waits as well.
 */
export const TOO_MUCH_WAITS = { ...NO_ROOM, isOnlyYours: true } as const;

function says(error: unknown, what: keyof typeof TOO_MUCH_WAITS): boolean {
  const { data } = error instanceof Error && "data" in error ? error : { data: undefined };
  return typeof data === "object" && data !== null && what in data;
}
/** Whether an error only says that somebody has to wait for room. */
export const isNoRoom = (error: unknown): boolean => says(error, "hasNoRoom");
/** Whether they wait only for their own strokes, and not for the server's memory. */
export const isOnlyYours = (error: unknown): boolean => says(error, "isOnlyYours");

const titleSchema = z.string().min(1).max(200);

/**
 * A board's row, without what is drawn on it: a drawing never travels with a
 * list or a title, only on the `strokes` stream. Its owner holds Admin, and
 * `acl` lists everyone else it is shared with (`[{ userId, level }]`).
 */
const boardSchema = z.object({
  id: z.string(),
  title: z.string(),
  ownerId: z.string(),
  acl: z.array(aceSchema).nullable(),
  createdAt: isoDateSchema,
  /** When it was drawn on last, a few seconds late, or its row changed. */
  updatedAt: isoDateSchema,
});

const whoSchema = z.object({
  id: z.string(),
  name: z.string(),
  isAgent: z.literal(true).optional(),
}) satisfies z.ZodType<Who>;

/** How long somebody is at the door of a board after they have knocked, in milliseconds. */
export const KNOCK_LASTS = 5 * 60_000;

/** What the name of an agent begins with among the pages at a board. */
export const AGENT = "agent:";

/** The name of an open page, which it gives itself. No two pages at a board have the same one. */
const pageSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((name) => !name.startsWith(AGENT), { error: "Only an agent's name begins like that" });

/** An agent that calls at a board. */
const visitSchema = z.object({
  id: z.string().min(1),
  /** The name that it gives itself, so two agents of one person are two. */
  agent: z.string().min(1).max(60),
  /** Which drawing and which words it knows, as an answer said it. */
  at: z.string().max(100).optional(),
});

/** The same when it looks or listens. */
const listenSchema = visitSchema.extend({
  /**
   * What its very last answer said, when `at` is from an earlier one. It hears a stroke
   * twice, because it passes over that at the end of an answer. But nobody should be told
   * twice to make something bigger.
   */
  last: z.string().max(100).optional(),
});

/** A key with which somebody's agents draw, as the list shows it: never the key itself. */
const boardKeySchema = z.object({
  id: z.string(),
  /** Null for one that an agent made by itself, on its person's own machine. */
  name: z.string().nullable(),
  createdAt: isoDateSchema,
  /** To the minute. */
  lastUsedAt: isoDateSchema.nullable(),
  expiresAt: isoDateSchema,
});

/** What an agent is told, and a mark for the drawing and the words that it knows with that. */
const toldSchema = z.object({ at: z.string(), says: z.string() });

/** The box that somebody means. */
const boxSchema = z.string().min(1).max(2_000);

/** Without what the database can't store. */
const storable = (text: z.ZodString): z.ZodString =>
  text.refine((one) => !one.includes("\0"), { error: "There can't be a null byte in it" });
/** What somebody writes. */
const textSchema = (longest: number): z.ZodString =>
  storable(z.string().trim().min(1).max(longest));
/** The name that a page gives to a word, or to a thread. */
const ownIdSchema = storable(z.string().min(1).max(100));
const threadTitleSchema = textSchema(120);

/** What was said in a thread, once. */
const wordSchema = z.object({
  id: z.string(),
  thread: z.string(),
  by: whoSchema,
  says: z.string(),
  pins: z.array(z.number().int()).readonly(),
  asks: z.literal(true).optional(),
  when: z.number(),
}) satisfies z.ZodType<Word>;

/** One conversation at a board, beside the drawing. */
const threadSchema = z.object({
  id: z.string(),
  title: z.string(),
  by: whoSchema,
  with: whoSchema.optional(),
  pins: z.array(z.object({ n: z.number().int(), on: z.string().optional() })).readonly(),
  isDone: z.literal(true).optional(),
  count: z.number().int(),
  last: wordSchema.optional(),
}) satisfies z.ZodType<Thread>;

/** A thread that is there, or one that a board doesn't keep any longer. */
export const threadNewsSchema = z.union([
  threadSchema,
  z.object({ id: z.string(), isGone: z.literal(true) }),
]);

/** In which thread an agent says something, by its title. */
const inThread = { in: threadTitleSchema.optional() };

/**
 * Why a stroke is too long, if it is. A page asks that itself before it sends one: with a message that
 * is too large its connection would break off, and once it's back, it would send the same one again.
 */
export function tooLong(sent: Sent): string | undefined {
  const text = JSON.stringify(sent);
  if (sent.undoes === undefined) {
    return text.length > LONGEST_STROKE
      ? "That's too much in one go: a stroke has at most 100,000 letters"
      : undefined;
  }
  return new TextEncoder().encode(text).length > LARGEST_UNDO
    ? "Taking that back needs more than 1 MB, and that's too much in one go"
    : undefined;
}

/** What a hand does in one go, on its way to the server. How many changes that can be, `wrongSent` says. */
const sentSchema: z.ZodType<Sent, Sent> = z
  .looseObject({
    id: z.string(),
    page: pageSchema,
    at: z.number(),
    changes: z.array(z.any()),
    beside: z.any().optional(),
    undoes: z.string().optional(),
    whole: z.literal(true).optional(),
  })
  .superRefine((sent, context) => {
    const message = tooLong(sent);
    if (message !== undefined) context.addIssue({ code: "custom", message });
  });

/** What became of it. A page needs all of that, also what only a later quickdraw-ui says. */
const answerSchema: z.ZodType<Answer, Answer> = z.looseObject({
  n: z.number().int().optional(),
  isTaken: z.literal(true).optional(),
  isGone: z.literal(true).optional(),
  wrong: z.array(z.string()),
});

/** The same for everybody, in the server's order and as it was done. */
const strokeSchema: z.ZodType<Stroke, Stroke> = z.looseObject({
  n: z.number().int(),
  id: z.string(),
  page: z.string(),
  by: whoSchema,
  changes: z.array(z.any()),
  beside: z.any().optional(),
  undoes: z.string().optional(),
});

/** The whole board. The server reads a stored one with this too, whatever else is in it. */
export const boardStartSchema: z.ZodType<Start, Start> = z.looseObject({
  n: z.number().int(),
  text: z.string(),
  beside: z.any(),
});

/** Comes in the place of the board, when a newer server has written that. */
const newerSchema = z.object({ isNewer: z.literal(true) }) satisfies z.ZodType<Newer>;

/** What a hand is doing right now. */
const handSchema: z.ZodType<Hand, Hand> = z
  .looseObject({})
  .refine((hand) => JSON.stringify(hand).length <= LONGEST_HAND, {
    error: `A hand has at most ${LONGEST_HAND} letters`,
  });

const seenHandSchema: z.ZodType<
  Hand & { by: Who; page: string },
  Hand & { by: Who; page: string }
> = z.looseObject({ by: whoSchema, page: z.string() });

/** Whether somebody may draw on a board, once that has changed. */
const levelSchema = z.object({ id: z.string(), canDraw: z.boolean() });

export const boardContract = defineContract("boardService", {
  describe:
    "Boards: drawings of an app that people and agents change together, live. A board belongs to somebody and is shared like a document: to look (Read), to draw (Moderate), or to share and delete it (Admin).",
  entity: boardSchema,
  methods: {
    // The read/write kit, on the board's row
    ...crud.contract({
      entity: boardSchema,
      get: { describe: "Reads one board's title, owner and access list, not its drawing." },
      list: { filter: ["ownerId"], sort: ["updatedAt", "title", "createdAt"] },
      create: {
        input: z.object({ title: titleSchema }),
        describe: "Creates an empty board owned by the caller.",
      },
      update: {
        input: z.object({ title: titleSchema.optional() }),
        describe: "Changes a board's title.",
      },
      delete: { describe: "Deletes a board with everything on it. Only a person may." },
    }),
    enter: mutation({
      input: z.object({
        id: z.string().min(1),
        page: pageSchema,
        at: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "The number of the last stroke that this page has heard, when it comes back to the board. A page that comes for the first time leaves it out.",
          ),
      }),
      output: z.object({ me: whoSchema, canDraw: z.boolean() }),
      describe:
        "Brings a page to a board, over a socket: its strokes are taken and its hand is seen until that socket goes. A page enters on every new connection, before it follows the streams and sends anything, since it may come from another server with strokes that this one has to fetch first. Answers who the caller is to the others there, and whether they may draw. That can change with their level on the board, and entering again tells. All open boards have a part of the server's memory together. While that is in use, a board that isn't open yet is refused (CONFLICT, with `hasNoRoom` in the error's data), and the same call goes through once others have closed one. A page that comes back (`at`) is let in for longer, since it may have strokes that nobody else has.",
    }),
    stroke: mutation({
      input: z.object({ id: z.string().min(1), sent: sentSchema }),
      output: answerSchema,
      describe:
        "Draws a stroke, for a page that has entered the board on this socket (CONFLICT for any other). Answers the stroke's number in the board's order and what couldn't be done (`wrong`, in words). Without a number, nothing was done. `isTaken` says that a name in it was taken, and `isGone` that a box isn't there any more. A stroke that is sent again with the same id is answered again, and drawn only once. While a newer server has the board, it's refused (CONFLICT), and the page keeps it for that one. The same happens while the server has no room for more (`hasNoRoom` in the error's data), or while too many of the caller's own strokes wait (`isOnlyYours` as well). Then the page sends it again after a while, and nothing is lost.",
    }),
    make: mutation({
      input: z.object({ title: titleSchema }),
      output: z.object({ id: z.string(), address: z.string(), at: z.string() }),
      describe:
        "Makes an empty board for an agent's person. Answers with its address in the web app, for whoever draws along, and with the first `at`.",
    }),
    // An agent reads and writes text, and has no connection that stays. So each call
    // says with `at` which drawing the agent knows, and each answer has the next one
    read: mutation({
      input: listenSchema.extend({ page: z.string().min(1).max(120).optional() }),
      output: toldSchema,
      describe:
        "Shows a board to an agent, in words: the open threads with their last words, who is there and what they have selected, the remarks, what the others have done since `at`, how the pages lie in rows, and the drawing as short text, or only one page of it. Each answer has an `at`, which stands for the drawing and the words that the agent knows now. It goes into the next call as it is. Whatever somebody has told this agent since then stands in front of every answer.",
    }),
    change: mutation({
      input: visitSchema.extend({ lines: z.string().min(1).max(20_000) }),
      output: toldSchema,
      describe:
        "Draws what an agent's lines say, as one stroke, such as `add Toolbar.Save: button \"Save\"`. Some of them can say where pages stand, never in pixels, such as `line up \"2 Chats\": Your chats, One chat`. The lines are read on the drawing that the agent has seen, which `at` stands for, and follow what others have renamed or moved since. Answers in words: what was done, what wasn't and why, what doesn't fit on the pages that it changed, and what the others have done meanwhile. While the server has no room for more, it's refused (CONFLICT), and the same lines can come again in a minute.",
    }),
    undo: mutation({
      input: visitSchema,
      output: toldSchema,
      describe:
        "Takes back the last stroke of an agent that still stands, and with the next call the one before. That's all the lines of a `change`. What others have worked on since then stays, and so does everything that isn't this agent's. Nobody can take back what was drawn before the server has started. Answers what has gone again, and what stays and why.",
    }),
    point: mutation({
      input: visitSchema.extend({ box: boxSchema }),
      output: toldSchema,
      describe: "Shows everybody the box that an agent means, by the address that it knows.",
    }),
    speak: mutation({
      input: visitSchema.extend({ says: textSchema(LONGEST_OF_AGENT), ...inThread }),
      output: toldSchema,
      describe:
        "Says something as an agent, in a thread beside the drawing. `in` is the thread by its title, and a title that isn't there yet begins one. Without it, it's the thread in which the agent was told something last. An address in brackets points at its box: `[Home.Menu] is too small` becomes `[1] is too small` for people, and the thread has that pin. An address that isn't there is refused (NOT_FOUND), with what is close to it.",
    }),
    ask: mutation({
      input: visitSchema.extend({
        question: textSchema(LONGEST_OF_AGENT),
        box: boxSchema.optional(),
        ...inThread,
      }),
      output: toldSchema,
      describe:
        "Asks a question in a thread, as `speak` says something there. `box` is what it's about, if the question doesn't point at that itself. The next word of a person in that thread is the answer, and ends the agent's wait at once. While its question there is open, the next one is refused (CONFLICT).",
    }),
    answer: mutation({
      input: visitSchema.extend({ answer: textSchema(LONGEST_WORD) }),
      output: toldSchema,
      describe:
        "Brings to the board what the agent's person told it in its chat, as the answer to its last open question there, in the person's name. Without an open question it's refused (CONFLICT).",
    }),
    wait: query({
      input: listenSchema,
      output: toldSchema.partial({ at: true }),
      describe:
        "Answers when it's an agent's turn. That's at once when a person says something in a thread of this agent's. Otherwise somebody has drawn or remarked something since `at`, and nobody has touched the board for 2.5 seconds. A hand that draws, carries or types touches it. The answer says who did what, and shows the pages that have changed. Without `at` it answers at once with all of the board. After 50 seconds without news it says so, and after the third time that the agent can stop. An answer without `at` has told nothing, so the last one stays. It ends with the request, when the agent's key is taken back, and when the server stops.",
    }),
    // Threads: what people and agents say to each other, beside the drawing
    say: mutation({
      input: z.object({
        id: z.string().min(1),
        word: z.object({
          /** The page's own name for it, */
          id: ownIdSchema,
          /** and for the thread. One that isn't there yet begins with this word. */
          thread: ownIdSchema,
          says: textSchema(LONGEST_WORD),
          /** The boxes that it points at, by their addresses. */
          on: z.array(boxSchema).max(MOST_PINS).optional(),
        }),
      }),
      output: z.object({}),
      describe:
        "Says something in a thread of a board, beside the drawing. The agent whose thread it is hears that at once. A new thread goes to the agent that has drawn at its boxes last, or else to the one that has waited longest. Whoever may see the board can talk there, also when they may only look. The server writes who says it, and counts the pins. A word that is sent again with the same id is said only once. A board has 200 open threads at most, and a thread 99 pins (CONFLICT). While the server has no room for more, a word is refused as well (CONFLICT, with `hasNoRoom` in the error's data).",
    }),
    words: query({
      input: z.object({ id: z.string().min(1), thread: ownIdSchema }),
      output: z.object({ words: z.array(wordSchema) }),
      describe:
        "Reads the last 200 words of a thread, the oldest first, of the 500 that it keeps. A thread that isn't there has none. Each new word comes with its thread, on the stream `threads`.",
    }),
    changeThread: mutation({
      input: z.object({
        id: z.string().min(1),
        thread: ownIdSchema,
        title: threadTitleSchema.optional(),
        isDone: z.boolean().optional(),
      }),
      output: z.object({}),
      describe:
        "Gives a thread another title, or says that it's done, or isn't any more. Whoever has begun it may do that, and whoever may draw. A new word opens it again. A board keeps the last 100 that are done.",
    }),
    // Keys, with which somebody lets agents on other machines draw on their boards
    keys: query({
      input: z.object({}),
      output: z.object({ api: z.string().nullable(), keys: z.array(boardKeySchema) }),
      describe:
        "Lists the keys with which the caller's agents draw on boards, but not the keys themselves. `api` is the address that belongs to them, or null when this server takes no keys.",
    }),
    makeKey: mutation({
      input: z.object({ name: z.string().trim().min(1).max(60) }),
      output: z.object({ api: z.string(), key: z.string() }),
      describe:
        "Makes a key for the caller's agents. It opens their boards and nothing else, for 30 days. Nobody gets to see it a second time. A person has five of them at most, and the next one is refused (CONFLICT), as is any on a server that takes no keys.",
    }),
    takeKeyBack: mutation({
      input: z.object({ key: z.string().min(1) }),
      output: z.object({}),
      describe:
        "Takes back one of the caller's keys, by its id in the list. It ends at once, also in the middle of an agent's call.",
    }),
    // The sharing kit, on the access list the policy reads
    ...sharing.contract({
      mode: "acl",
      methods: ["share", "shareByName", "unshare", "setLevel", "listShares"],
      describe: {
        share:
          "Shares a board with somebody: Read to look, Moderate to draw, Admin to share it as well. Whoever is on it at another level stays as they are (CONFLICT), and `setLevel` changes that.",
        shareByName:
          "Shares a board, as `share` does, with whoever has this name. Capital letters make no difference, unless two people differ in nothing else. An email address finds nobody.",
      },
    }),
    leave: mutation({
      input: z.object({ id: z.string().min(1) }),
      output: z.object({}),
      describe:
        "Takes the caller off a board that somebody else has shared with them. They don't see it any more, until it's shared with them again. Its owner can't leave it, only delete it (CONFLICT).",
    }),
    knock: mutation({
      input: z.object({ id: z.string().min(1).max(100) }),
      output: z.object({}),
      describe:
        "Knocks at the door of a board that isn't shared with the caller, over a socket. Whoever may share the board and is there sees who it is, for five minutes or until the caller's page goes. The answer is always the same, whether there is such a board or not, and whether somebody has said no. A person can knock five times a minute (RATE_LIMITED).",
    }),
    turnAway: mutation({
      input: z.object({ id: z.string().min(1), userId: z.string().min(1) }),
      output: z.object({}),
      describe:
        "Says no to somebody who is at the door of a board. Nobody tells them, and nobody hears them knock at this board for the next hour. To let them in, share the board with them.",
    }),
    // The admin screens: every board, for holders of a service-wide Admin
    // grant, who may change its title and delete it. No adminCreate: a board
    // needs an owner, which no admin edit writes
    ...admin.contract({
      entity: boardSchema,
      filter: ["ownerId"],
      sort: ["updatedAt", "title", "createdAt"],
      editable: ["title"],
      expose: [
        "adminList",
        "adminGet",
        "adminUpdate",
        "adminDelete",
        "adminMeta",
        "adminSubscribers",
        "adminReemit",
      ],
    }),
  },
  streams: {
    strokes: {
      describe:
        "The whole board, then every stroke on it, one number (`n`) after the other. The whole board, an item with a `text`, can also come again in the middle: then it begins anew from there. A stroke can arrive twice, so skip a number that is known already. During a deploy, `isNewer` can come in the place of all that: a newer server has written the board, and this one can't read it. Then it draws nothing there any more, and the newer one tells the whole board.",
      item: z.union([boardStartSchema, strokeSchema, newerSchema]),
      scope: "id",
      access: { entry: "Read" },
    },
    hands: {
      describe:
        "What the hands at a board do, the subscriber's own among them. It begins with what every page there did last. A hand with nothing in it but `by` and `page` has gone.",
      item: seenHandSchema,
      scope: "id",
      volatile: true,
      access: { entry: "Read" },
    },
    threads: {
      describe:
        "The threads of a board: all of them at first, one item each, and then every one that is new or has changed. A thread has its newest word (`last`), so every new word comes that way. One with `isGone` isn't kept any longer.",
      item: threadNewsSchema,
      scope: "id",
      access: { entry: "Read" },
    },
    knocks: {
      describe:
        "Who is at the door of a board right now, for whoever may let them in: a person, not an agent. Each item has all of them, the first one first.",
      item: z.object({ people: z.array(whoSchema) }),
      scope: "id",
      access: { entry: "Admin" },
    },
  },
  events: {
    level: {
      describe:
        "Whether somebody may draw on a board has changed, because its owner gave them another level. It goes to all of their sockets. Who may not see the board any more hears of it by the end of its streams instead.",
      payload: levelSchema,
    },
  },
  channels: {
    hand: {
      describe:
        "What the hand of a page does that has entered the board, 20 times a second at most. Nobody stores it. A box that it types in or carries is its own for the next 4 seconds: others can't move or remove it. Whoever may only look is seen where they point, and holds nothing. A hand with nothing in it says that the page closes, so the server doesn't wait for it to come back.",
      payload: z.object({ id: z.string().min(1), page: pageSchema, hand: handSchema }),
      ratePerSecond: 30,
      requires: { room: ({ id }) => boardRoom(id) },
    },
  },
});
