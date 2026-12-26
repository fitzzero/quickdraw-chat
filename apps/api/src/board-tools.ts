/**
 * The tools with which an agent draws on boards: read, change, and a new one.
 * They call the API and don't write by themselves, because only the API has the
 * open boards, and so everybody at one hears of it at once.
 *
 * One process of the MCP server is one session of an agent. So what the agent
 * has seen is kept here: how far it knows each board, and whether it has got the
 * page about the language.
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
}

/** One of the registry's own tools (`customTools`). */
interface Tool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  readonly handler: (call: { readonly arguments: unknown }) => Promise<string>;
}

const seenSchema = z.object({ n: z.number(), says: z.string() });
const rowSchema = z.object({ id: z.string(), title: z.string(), updatedAt: z.string() });
const replySchema = z.union([
  z.object({ ok: z.literal(true), d: z.unknown() }),
  z.object({ ok: z.literal(false), e: z.object({ code: z.string(), message: z.string() }) }),
]);

/** The id in a board's address, or the id itself. */
const idOf = (board: string): string => /([^/]+)\/?(?:[?#].*)?$/u.exec(board)?.[1] ?? board;

class Boards {
  private readonly agent = randomUUID().slice(0, 8);
  /** Up to which stroke the agent has seen each board. */
  private readonly seen = new Map<string, number>();
  private knowsTheLanguage = false;
  private key: Promise<string> | undefined;

  constructor(private readonly access: BoardAccess) {}

  /** The first answer brings the page about the language, whichever tool it's from. */
  private answer(text: string): string {
    if (this.knowsTheLanguage) return text;
    this.knowsTheLanguage = true;
    return `${PAGE}\n${text}`;
  }

  private async call(method: string, input: object): Promise<unknown> {
    const api = this.access.api();
    const fail = (code: ErrorCode, why: string): never => {
      throw new QuickdrawError(code, why);
    };
    this.key ??= this.access.key();
    const response = await fetch(`${api}${AGENTS_PATH}/boardService/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await this.key}` },
      body: JSON.stringify(input),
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

  private async see(method: string, board: string, input: object): Promise<string> {
    const id = idOf(board);
    const { agent } = this;
    const { n, says } = seenSchema.parse(await this.call(method, { id, agent, ...input }));
    this.seen.set(id, n);
    return this.answer(says);
  }

  public read(board: string, page?: string): Promise<string> {
    return this.see("read", board, { page });
  }

  public change(board: string, lines: string): Promise<string> {
    return this.see("change", board, { at: this.seen.get(idOf(board)), lines });
  }

  public async list(): Promise<string> {
    const input = { limit: 30, sort: { field: "updatedAt", direction: "desc" } };
    const { items } = z.object({ items: z.array(rowSchema) }).parse(await this.call("list", input));
    if (items.length === 0) return this.answer("There are no boards yet. board_new makes one.");
    const lines = items.map(({ id, title, updatedAt }) => `  ${id}: "${title}", ${updatedAt}`);
    return this.answer(["The boards, the last one first:", ...lines].join("\n"));
  }

  public async create(title: string): Promise<string> {
    const { id } = rowSchema.parse(await this.call("create", { title }));
    this.seen.set(id, 0);
    const address = `${this.access.web()}/experimental/board/${id}`;
    return this.answer(`The board "${title}" is there: ${address}`);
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
      for (const part of answer.data?.result.content ?? []) {
        const text: unknown = JSON.parse(part.text);
        if (typeof text === "string") part.text = text;
      }
      done(null, `${JSON.stringify(answer.data ?? message)}\n`);
    },
  });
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
      name: "board_change",
      description:
        "Draws on a board, with small changes in short text. Everybody at the board sees it at once. Answers what was done, what wasn't and why, and what the others have done since you looked last.",
      inputSchema: changeSchema,
      handler: (call) => {
        const { board, lines } = changeSchema.parse(call.arguments);
        return boards.change(board, lines);
      },
    },
    {
      name: "board_new",
      description: "Makes a new, empty drawing board, and answers with its address.",
      inputSchema: newSchema,
      handler: (call) => boards.create(newSchema.parse(call.arguments).title),
    },
  ];
}
