/**
 * The tools with which an agent draws on boards, together with whoever is there.
 * They call the API and don't write by themselves, because only the API has the
 * open boards, and so everybody at one hears of it at once.
 *
 * One process of the MCP server is one session of an agent. So what the agent
 * knows is kept here: each board up to which stroke, and whether it has got the
 * page about the language.
 *
 * Their descriptions say how one draws together, since an agent reads them before
 * it does anything.
 */

import { randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { QuickdrawError, type ErrorCode } from "@fitzzero/quickdraw-core";
import { PAGE } from "@fitzzero/quickdraw-ui/bones";
import { z } from "zod";
import { AGENTS_PATH } from "./auth/board-keys.js";

/** Where the boards are, and as whom. */
interface BoardAccess {
  /** The API's address. */
  readonly api: () => string;
  /** The web app's address, for the link to a new board. */
  readonly web: () => string;
  /** The key for the person whom this agent works for. */
  readonly key: () => Promise<string>;
  /** Ends with the agent's session. */
  readonly session?: AbortSignal;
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

const toldSchema = z.object({ n: z.number().optional(), says: z.string() });
const rowSchema = z.object({ id: z.string(), title: z.string(), updatedAt: z.string() });
const replySchema = z.union([
  z.object({ ok: z.literal(true), d: z.unknown() }),
  z.object({ ok: z.literal(false), e: z.object({ code: z.string(), message: z.string() }) }),
]);

/** The id in a board's address, or the id itself. */
const idOf = (board: string): string => /([^/]+)\/?(?:[?#].*)?$/u.exec(board)?.[1] ?? board;

class Boards {
  private readonly agent = randomUUID().slice(0, 8);
  /** Up to which stroke the agent has seen each board. Its lines are read on that drawing. */
  private readonly seen = new Map<string, number>();
  /**
   * Up to which stroke it has listened there. Every answer ends with what the
   * others have done, but an agent that is busy drawing passes over that. So only
   * a look or a wait counts here, and the next wait tells it what came meanwhile.
   */
  private readonly heard = new Map<string, number>();
  /** The boards where it has done more than look. Where it hasn't, it doesn't have to wait for its turn. */
  private readonly begun = new Set<string>();
  private knowsTheLanguage = false;
  private key: string | undefined;

  constructor(private readonly access: BoardAccess) {}

  /** The first answer brings the page about the language, whichever tool it's from. */
  private tell(text: string): string {
    if (this.knowsTheLanguage) return text;
    this.knowsTheLanguage = true;
    return `${PAGE}\n${text}`;
  }

  private async call(method: string, input: object, signal?: AbortSignal): Promise<unknown> {
    const api = this.access.api();
    const fail = (code: ErrorCode, why: string): never => {
      throw new QuickdrawError(code, why);
    };
    this.key ??= await this.access.key();
    const response = await fetch(`${api}${AGENTS_PATH}/boardService/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.key}` },
      body: JSON.stringify(input),
      ...(signal && { signal }),
    }).catch(() => fail("NOT_FOUND", `The API doesn't answer at ${api}. "bun run dev" starts it`));
    const reply = replySchema.safeParse(await response.json().catch(() => undefined));
    if (!reply.success) {
      return fail("FORBIDDEN", `The API at ${api} takes no keys for boards, only a local one does`);
    }
    if (reply.data.ok) return reply.data.d;
    const { code, message } = reply.data.e;
    if (code === "UNAUTHENTICATED") {
      return fail(code, "This agent's key was taken back. Its next session gets another one");
    }
    if (code === "FORBIDDEN") {
      return fail(code, "There's no such board, or you may not do that. board_read lists yours");
    }
    return fail("VALIDATION", message);
  }

  /** One call at a board. `knows` is what counts for it: what the agent has seen there, or heard. */
  private async at(
    board: string,
    knows: Map<string, number>,
    method: string,
    input: object = {},
    signal?: AbortSignal,
  ): Promise<string> {
    const id = idOf(board);
    const call = { id, agent: this.agent, at: knows.get(id), ...input };
    const { n, says } = toldSchema.parse(await this.call(method, call, signal));
    if (method !== "read") this.begun.add(id);
    // Without a number there was nothing to tell
    if (n !== undefined) for (const known of [knows, this.seen]) known.set(id, n);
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

  public point(board: string, box: string): Promise<string> {
    return this.at(board, this.seen, "point", { box });
  }

  public ask(board: string, box: string, question: string): Promise<string> {
    return this.at(board, this.seen, "ask", { box, question });
  }

  public answer(board: string, answer: string): Promise<string> {
    return this.at(board, this.seen, "answer", { answer });
  }

  public async list(): Promise<string> {
    const input = { limit: 30, sort: { field: "updatedAt", direction: "desc" } };
    const { items } = z.object({ items: z.array(rowSchema) }).parse(await this.call("list", input));
    if (items.length === 0) return this.tell("There are no boards yet. board_new makes one.");
    const lines = items.map(({ id, title, updatedAt }) => `  ${id}: "${title}", ${updatedAt}`);
    return this.tell(["The boards, the last one first:", ...lines].join("\n"));
  }

  public async create(title: string): Promise<string> {
    const { id } = rowSchema.parse(await this.call("create", { title }));
    // It's empty, so there's nothing to see yet
    this.seen.set(id, 0);
    this.heard.set(id, 0);
    this.begun.add(id);
    const address = `${this.access.web()}/experimental/board/${id}`;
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
const pointSchema = z.object({
  board: boardSchema,
  box: z.string().min(1).max(2_000).describe("The box, by its name or its address"),
  question: z.string().min(1).max(300).optional().describe("A short question about it"),
  answer: z
    .string()
    .min(1)
    .max(2_000)
    .optional()
    .describe(
      "What somebody told you in the chat, in their words. It answers your open question there",
    ),
});
const waitSchema = z.object({ board: boardSchema });
const newSchema = z.object({ title: z.string().min(1).max(200) });

/** The tools of one session of an agent. */
export function boardTools(access: BoardAccess): Tool[] {
  const boards = new Boards(access);
  return [
    {
      name: "board_read",
      description:
        "Shows a drawing board in words: who is there, the remarks, and the drawing as short text. People and agents draw on a board together, live. Without a board, it lists them.",
      inputSchema: readSchema,
      handler: (call) => {
        const { board, page } = readSchema.parse(call.arguments);
        return board === undefined ? boards.list() : boards.read(board, page);
      },
    },
    {
      name: "board_wait",
      description:
        "Waits until it's your turn, so that you draw with people like somebody who listens. It answers once somebody has drawn or said something and rests, and tells you who did what. Call it when you come to a board, where it answers at once with what's there, and again after each of your turns. It takes up to 50 seconds, and says when you can stop.",
      inputSchema: waitSchema,
      handler: (call) => boards.wait(waitSchema.parse(call.arguments).board, call.signal),
    },
    {
      name: "board_change",
      description:
        "Draws on a board, with small changes in short text. Everybody there watches each line being drawn. So draw about five boxes at a time, from the outside in, and then call board_wait. Go on from what the others have begun: fill it in, and give a name to what they left without one. What they have drawn stays as it is, unless they want it changed. Leave room for their own ideas, and don't finish everything alone. Answers what was done, what wasn't and why, what doesn't fit, and what the others have done meanwhile.",
      inputSchema: changeSchema,
      handler: (call) => {
        const { board, lines } = changeSchema.parse(call.arguments);
        return boards.change(board, lines);
      },
    },
    {
      name: "board_point",
      description:
        "Shows everybody at a board which box you mean, or asks a short question there. Ask only when the answer changes what you'd draw next. Otherwise draw what you think is right, because they can change it. A question stays at its box until somebody answers it, and board_wait tells you the answer. When somebody answers in the chat instead, bring that onto the board with `answer`, in their own words. Never use it for an answer that you made up. You have one open question at a time. When its box is gone, nobody has answered.",
      inputSchema: pointSchema,
      handler: (call) => {
        const { board, box, question, answer } = pointSchema.parse(call.arguments);
        if (question !== undefined && answer !== undefined) {
          throw new QuickdrawError("VALIDATION", "Either a question or an answer, one at a time");
        }
        if (answer !== undefined) return boards.answer(board, answer);
        if (question !== undefined) return boards.ask(board, box, question);
        return boards.point(board, box);
      },
    },
    {
      name: "board_new",
      description:
        "Makes a new, empty drawing board, and answers with its address. Give that to whoever draws with you.",
      inputSchema: newSchema,
      handler: (call) => boards.create(newSchema.parse(call.arguments).title),
    },
  ];
}
