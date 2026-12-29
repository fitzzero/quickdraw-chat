/**
 * The tools with which an agent draws on boards, together with whoever is there.
 * They call the API and don't write by themselves, because only the API has the
 * open boards, and so everybody at one hears of it at once. That's the API on this
 * machine, or a test site for which a person has made a key.
 *
 * One process of the MCP server is one session of an agent. So what the agent
 * knows is kept here: each board up to which stroke, and whether it has got the
 * pages about the language.
 *
 * Their descriptions say how one draws together, since an agent reads them before
 * it does anything.
 */

import { randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError, type ErrorCode } from "@fitzzero/quickdraw-core";
import { BOARD_PAGE } from "@fitzzero/quickdraw-ui/board";
import { PAGE } from "@fitzzero/quickdraw-ui/bones";
import { z } from "zod";
import { AGENTS_PATH } from "./auth/board-keys.js";
import { ABOUT_BOARDS, quoted, WHOM_TO_DRAW_FOR } from "./services/board/whose.js";

/** Where the boards are, and as whom. */
export interface BoardAccess {
  /** The API's address. */
  readonly api: () => string;
  /** The key for the person whom this agent works for. */
  readonly key: () => Promise<string>;
  /** Whether that's an API on another machine, whose keys only a person can make. */
  readonly isElsewhere?: boolean;
  /** Ends with the agent's session. */
  readonly session?: AbortSignal;
}

/**
 * The boards at a test site, when somebody has put a key for them into the
 * environment (BOARD_URL and BOARD_KEY), or else those on this machine.
 */
export function boardAccessFrom(
  { BOARD_URL: url = "", BOARD_KEY: key = "" }: NodeJS.ProcessEnv,
  here: Pick<BoardAccess, "api" | "key">,
): Pick<BoardAccess, "api" | "key" | "isElsewhere"> {
  if (url === "" && key === "") return here;
  return {
    isElsewhere: true,
    api: () => {
      if (url !== "" && key !== "") return url.replace(/\/+$/u, "");
      const missing = url === "" ? "BOARD_URL" : "BOARD_KEY";
      throw new QuickdrawError("VALIDATION", `${missing} is missing, and the two belong together`);
    },
    key: () => Promise.resolve(key),
  };
}

/** One of the registry's own tools (`customTools`). */
interface Tool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  readonly handler: (call: Call) => Promise<string>;
}
interface Call {
  readonly arguments: unknown;
  /** Ends when the agent doesn't want the answer any more. */
  readonly signal?: AbortSignal;
}

const toldSchema = z.object({ at: z.string().optional(), says: z.string() });
const rowSchema = z.object({ id: z.string(), title: z.string(), updatedAt: z.string() });
const madeSchema = z.object({ id: z.string(), address: z.string(), at: z.string() });
const replySchema = z.union([
  z.object({ ok: z.literal(true), d: z.unknown() }),
  z.object({ ok: z.literal(false), e: z.object({ code: z.string(), message: z.string() }) }),
]);

type Reply = z.infer<typeof replySchema>;

/** During a deploy the API is away for a few seconds. So long an agent asks again, and how often, in milliseconds. */
const [AWAY, AGAIN] = [30_000, 1_000];
/** These change nothing, so they can go once more. A stroke could be drawn twice. */
const LOOKS: ReadonlySet<string> = new Set(["read", "wait"]);

/** A question, or an answer to the last one. */
interface Asked {
  readonly question?: string | undefined;
  readonly box?: string | undefined;
  readonly in?: string | undefined;
  readonly answer?: string | undefined;
}

/** The id in a board's address, or the id itself. */
const idOf = (board: string): string => /([^/]+)\/?(?:[?#].*)?$/u.exec(board)?.[1] ?? board;

class Boards {
  private readonly agent = randomUUID().slice(0, 8);
  /** Which drawing the agent has seen at each board, in the server's word for it. Its lines are read on that one. */
  private readonly seen = new Map<string, string>();
  /**
   * And up to which one it has listened there. Every answer ends with what the
   * others have done, but an agent that is busy drawing passes over that. So only
   * a look or a wait counts here, and the next wait tells it what came meanwhile.
   * What somebody has told it stands in front of each answer, so that counts at once.
   */
  private readonly heard = new Map<string, string>();
  /** The boards where it has done more than look. Where it hasn't, it doesn't have to wait for its turn. */
  private readonly begun = new Set<string>();
  private knowsTheLanguage = false;
  private key: string | undefined;
  /** The API has answered once, so it's the right one, and comes back when it's away. */
  private hasAnswered = false;

  constructor(private readonly access: BoardAccess) {}

  /** The first answer brings the pages about the language, whichever tool it's from: the drawing, and the board. */
  private tell(text: string): string {
    if (this.knowsTheLanguage) return text;
    this.knowsTheLanguage = true;
    return `${PAGE}\n${BOARD_PAGE}\n${text}`;
  }

  /** Asks the API once. While it's away nothing answers, or whatever stands in front of it does. */
  private async send(
    method: string,
    input: object,
    signal?: AbortSignal,
  ): Promise<Reply | undefined> {
    const api = this.access.api();
    this.key ??= await this.access.key();
    const response = await fetch(`${api}${AGENTS_PATH}/boardService/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
      body: JSON.stringify(input),
      ...(signal && { signal }),
    }).catch(() => undefined);
    const reply = replySchema.safeParse(await response?.json().catch(() => undefined));
    if (reply.success) return reply.data;
    if (response === undefined || response.status >= 500) return undefined;
    throw new QuickdrawError("FORBIDDEN", `The API at ${api} takes no keys for boards`);
  }

  private async call(method: string, input: object, signal?: AbortSignal): Promise<unknown> {
    const { isElsewhere = false } = this.access;
    const fail = (code: ErrorCode, why: string): never => {
      throw new QuickdrawError(code, why);
    };
    const until = Date.now() + (this.hasAnswered && LOOKS.has(method) ? AWAY : 0);
    let reply = await this.send(method, input, signal);
    while (reply === undefined && Date.now() < until) {
      await pause(AGAIN, undefined, { signal });
      reply = await this.send(method, input, signal);
    }
    if (reply === undefined) {
      const how = isElsewhere ? "" : `. "bun run dev" starts it`;
      const first = LOOKS.has(method)
        ? ""
        : ". Read the board first, because this may have arrived";
      const what = this.hasAnswered ? `, but it did before. Try again in a moment${first}` : how;
      return fail("NOT_FOUND", `The API doesn't answer at ${this.access.api()}${what}`);
    }
    this.hasAnswered = true;
    if (reply.ok) return reply.d;
    const { code, message } = reply.e;
    if (code === "UNAUTHENTICATED") {
      const why = isElsewhere
        ? "This key was taken back, or it's too old. Your person makes another one at a board, under Agents"
        : "This agent's key was taken back. Its next session gets another one";
      return fail(code, why);
    }
    if (code === "FORBIDDEN") {
      return fail(code, "There's no such board, or you may not do that. board_read lists yours");
    }
    return fail("VALIDATION", message);
  }

  /** One call at a board. `knows` is what counts for it: what the agent has seen there, or heard. */
  private async at(
    board: string,
    knows: Map<string, string>,
    method: string,
    input: object = {},
    signal?: AbortSignal,
  ): Promise<string> {
    const id = idOf(board);
    const last = knows === this.heard ? { last: this.seen.get(id) } : {};
    const call = { id, agent: this.agent, at: knows.get(id), ...last, ...input };
    const { at, says } = toldSchema.parse(await this.call(method, call, signal));
    if (method !== "read") this.begun.add(id);
    // Without it there was nothing to tell
    if (at !== undefined) for (const known of [knows, this.seen]) known.set(id, at);
    return this.tell(says);
  }

  public read(board: string, page?: string): Promise<string> {
    return this.at(board, this.heard, "read", { page });
  }

  public wait(board: string, signal?: AbortSignal): Promise<string> {
    const ends = [signal, this.access.session].filter((one) => one !== undefined);
    // An agent that comes to a board tends to look first and wait then, and people wait for it meanwhile
    if (!this.begun.has(idOf(board))) this.heard.delete(idOf(board));
    return this.at(board, this.heard, "wait", {}, AbortSignal.any(ends));
  }

  public change(board: string, lines: string): Promise<string> {
    return this.at(board, this.seen, "change", { lines });
  }

  public undo(board: string): Promise<string> {
    return this.at(board, this.seen, "undo");
  }

  public point(board: string, box: string): Promise<string> {
    return this.at(board, this.seen, "point", { box });
  }

  public say(board: string, speech: object): Promise<string> {
    return this.at(board, this.seen, "speak", speech);
  }

  /** Asks something, or brings the answer that somebody gave in the chat. */
  public ask(board: string, { answer, ...about }: Asked): Promise<string> {
    if ((about.question === undefined) === (answer === undefined)) {
      throw new QuickdrawError("VALIDATION", "Either a question or an answer, one at a time");
    }
    return answer === undefined
      ? this.at(board, this.seen, "ask", about)
      : this.at(board, this.seen, "answer", { answer });
  }

  public async list(): Promise<string> {
    const input = { limit: 30, sort: { field: "updatedAt", direction: "desc" } };
    const { items } = z.object({ items: z.array(rowSchema) }).parse(await this.call("list", input));
    if (items.length === 0) return this.tell("There are no boards yet. board_new makes one.");
    const lines = items.map(
      ({ id, title, updatedAt }) => `  ${id}: ${quoted(title)}, ${updatedAt}`,
    );
    return this.tell([ABOUT_BOARDS, "The boards, the last one first:", ...lines].join("\n"));
  }

  public async make(title: string): Promise<string> {
    const { id, address, at } = madeSchema.parse(await this.call("make", { title }));
    // It's empty, so there's nothing to see yet
    this.seen.set(id, at);
    this.heard.set(id, at);
    this.begun.add(id);
    return this.tell(`The board "${title}" is there: ${address}`);
  }
}

const messageSchema = z.looseObject({
  result: z.looseObject({
    content: z.array(z.looseObject({ type: z.literal("text"), text: z.string() })),
  }),
});

/**
 * A way to stdout for the MCP server, on which a tool's text stays a text.
 *
 * quickdraw-5.0 finding: core writes every answer as JSON, also one that is a
 * text already. An agent then reads "\n" for each line break, and a backslash
 * before each quote.
 */
export function plainText(): Transform {
  return new Transform({
    // one message a time, and each of them is a line
    transform: (line: Buffer, _encoding, done) => {
      const message: unknown = JSON.parse(line.toString());
      const answer = messageSchema.safeParse(message);
      for (const part of answer.data?.result.content ?? []) part.text = asText(part.text);
      done(null, `${JSON.stringify(answer.data ?? message)}\n`);
    },
  });
}

/** The text that core has written as JSON, or the same when it's anything else. */
function asText(json: string): string {
  try {
    const text: unknown = JSON.parse(json);
    return typeof text === "string" ? text : json;
  } catch {
    return json;
  }
}

const boardSchema = z.string().min(1).max(500).describe("A board's id or its address");
const readSchema = z.object({
  board: boardSchema.optional(),
  page: z.string().min(1).max(120).optional().describe("Only this page of the drawing"),
});
const changeSchema = z.object({
  board: boardSchema,
  lines: z
    .string()
    .min(1)
    .max(20_000)
    .describe('Small changes, one a line, such as: add Home.Save: button "Save"'),
});
const boxSchema = z.string().min(1).max(2_000);
const pointSchema = z.object({
  board: boardSchema,
  box: boxSchema.describe("The box, by its name or its address"),
});
const inSchema = z
  .string()
  .min(1)
  .max(120)
  .optional()
  .describe(
    "Leave it out to answer where somebody has told you something last. For anything else it's a thread by its title, and one that isn't there yet begins with it",
  );
const saySchema = z.object({
  board: boardSchema,
  says: z
    .string()
    .min(1)
    .max(600)
    .describe("One or two sentences, such as: [Hoard.Dragon] is too small for a thumb"),
  in: inSchema,
});
const askSchema = z.object({
  board: boardSchema,
  question: z.string().min(1).max(600).optional().describe("One short question"),
  box: boxSchema.optional().describe("The box that it's about, by its name or its address"),
  in: inSchema,
  answer: z
    .string()
    .min(1)
    .max(2_000)
    .optional()
    .describe(
      "What somebody told you in the chat, in their words. It answers your last open question there",
    ),
});
const onlyBoardSchema = z.object({ board: boardSchema });
const newSchema = z.object({ title: z.string().min(1).max(200) });

/** The tools of one session of an agent. */
export function boardTools(access: BoardAccess): Tool[] {
  const boards = new Boards(access);
  const tools: Tool[] = [
    {
      name: "board_read",
      description:
        "Shows a drawing board in words: the open threads with what was said last, who is there, the remarks, how the pages lie in rows, and the drawing as short text. People and agents draw on a board together, live. Without a board, it lists them.",
      inputSchema: readSchema,
      handler: (call) => {
        const { board, page } = readSchema.parse(call.arguments);
        return board === undefined ? boards.list() : boards.read(board, page);
      },
    },
    {
      name: "board_wait",
      description:
        "Waits until it's your turn, so that you draw with people like somebody who listens. It answers at once when somebody tells you something in a thread. Otherwise it answers once somebody has drawn something and rests, and tells you who did what. What you're told stands at the top, with the boxes that it's about. Call it when you come to a board, where it answers at once with what's there, and again after each of your turns. It takes up to 50 seconds, and says when you can stop.",
      inputSchema: onlyBoardSchema,
      handler: (call) => boards.wait(onlyBoardSchema.parse(call.arguments).board, call.signal),
    },
    {
      name: "board_change",
      description:
        'Draws on a board, with small changes in short text. Draw the page with its two or three large parts first, so that everybody sees at once what comes. Then fill it in with one more call. They watch your boxes come one after another. While somebody draws along on the same page, draw only the next part of it, and then call board_wait. Go on from what the others have begun: fill it in, and give a name to what they left without one. What they have drawn stays as it is, unless they want it changed. Leave room for their own ideas, and don\'t finish everything alone. A box can look another way, such as a list that is empty or still loads. That takes two lines, because what names no state is there in all of them: `set Shop.List.Row: only in filled` and `add Shop.List.Hint: text "Nothing here yet", only in empty`. Each state has its word at the corner of the box, and people press it to see that one. The same call also says where pages stand, and never in pixels. `line up "2 Chats": Your chats, One chat` puts them in a row, with a heading beside it. `add Help: screen, right of Landing` puts a new page beside another one. `write "Ask first": above Landing` writes a sentence on the board, and `write "Never works": at Danger Zone` leaves a remark at a box. `remove "Ask first"` takes it away. Answers what was done, what wasn\'t and why, what doesn\'t fit, and what the others have done meanwhile.',
      inputSchema: changeSchema,
      handler: (call) => {
        const { board, lines } = changeSchema.parse(call.arguments);
        return boards.change(board, lines);
      },
    },
    {
      name: "board_undo",
      description:
        "Takes back the last thing that you've done at a board: all the lines of one board_change. Call it when somebody wants that gone again. If what they mean took you several calls, call it once for each. What others have worked on since then stays, and it never takes back anything of theirs. Answers what is gone now, or why it isn't.",
      inputSchema: onlyBoardSchema,
      handler: (call) => boards.undo(onlyBoardSchema.parse(call.arguments).board),
    },
    {
      name: "board_point",
      description:
        "Shows everybody at a board which box you mean. Whoever follows you is taken to it.",
      inputSchema: pointSchema,
      handler: (call) => {
        const { board, box } = pointSchema.parse(call.arguments);
        return boards.point(board, box);
      },
    },
    {
      name: "board_say",
      description:
        "Says something in a thread beside the drawing, where people and agents talk at a board. Answer with your pen. Say something only when it can't be drawn, in one or two sentences. When somebody tells you what they want, draw it right away instead of announcing it. Everybody sees that you're there, and watches your boxes come. So don't greet them, and don't say what you have drawn. Point at a box with its address in brackets: `[Hoard.Dragon] is too small`. People see a number there, and at the box. What you find in a drawing without being asked goes into one thread of its own, with a title.",
      inputSchema: saySchema,
      handler: (call) => {
        const { board, ...speech } = saySchema.parse(call.arguments);
        return boards.say(board, speech);
      },
    },
    {
      name: "board_ask",
      description:
        "Asks a short question in a thread at a board. Ask only when the answer changes what you'd draw next. Otherwise draw what you think is right, because they can change it. The next word of a person in that thread is the answer, and board_wait tells you at once. When somebody answers in the chat instead, bring that to the board with `answer`, in their own words. Never use it for an answer that you made up.",
      inputSchema: askSchema,
      handler: (call) => {
        const { board, ...asked } = askSchema.parse(call.arguments);
        return boards.ask(board, asked);
      },
    },
    {
      name: "board_new",
      description:
        "Makes a new, empty drawing board, and answers with its address. Give that to whoever draws with you.",
      inputSchema: newSchema,
      handler: (call) => boards.make(newSchema.parse(call.arguments).title),
    },
  ];
  const about = `${ABOUT_BOARDS} ${WHOM_TO_DRAW_FOR}`;
  return tools.map((tool) => ({ ...tool, description: `${tool.description} ${about}` }));
}
