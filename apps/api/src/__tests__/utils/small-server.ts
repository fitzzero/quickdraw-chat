/**
 * A server on which all open boards have little memory together, so that all of it is soon in use. And
 * people with pages at them, each on a line of its own that a test can cut. What a board takes is counted in
 * small boards here: each takes one of these at least (`LEAST`).
 */

import { type Change, writeText } from "@fitzzero/quickdraw-ui/bones";
import { testPrisma } from "@project/db/testing";
import { expect, vi } from "vitest";
import { boards } from "../../services/board/rooms.js";
import { LEAST } from "../../services/board/weight.js";
import { createTestUser } from "../factories/user-factory.js";
import { type ApiTestApp, startTestApp, type StartOptions, user } from "./app.js";
import { BoardPage } from "./board-page.js";
import { Line } from "./line.js";

const PATIENCE = 8_000;

export const HOME: Change = {
  do: "add",
  box: { name: "Home", kind: "screen", wide: 390, high: 844 },
};
export const inHome = (name: string): Change => ({ do: "add", into: "Home", box: { name } });
/** A page with so many boxes. 500 of them take as much as a small board. */
export const pageOf = (name: string, many: number): Change => ({
  do: "add",
  box: {
    ...{ name, kind: "screen" },
    inside: Array.from({ length: many }, (_, k) => ({ name: `${k.toString(36)}x` })),
  },
});

/** Somebody's page at a board, and the line that it hangs on. */
export interface Opened {
  readonly page: BoardPage;
  readonly line: Line;
}

export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** New accounts with these names. */
export const people = (...names: string[]): Promise<string[]> =>
  Promise.all(names.map(async (name) => (await createTestUser({ name })).id));

/** A new board of somebody's, and who else may do what there. */
export async function boardOf(
  ownerId: string,
  others: Readonly<Record<string, "Read" | "Moderate">> = {},
): Promise<string> {
  const acl = Object.entries(others).map(([userId, level]) => ({ userId, level }));
  return (await testPrisma.board.create({ data: { title: "Shop", ownerId, acl } })).id;
}

/** What stands in the board's row. */
export async function drawingOf(id: string): Promise<string> {
  return (await testPrisma.board.findUniqueOrThrow({ where: { id } })).drawing;
}
export const textOf = ({ page }: Opened): string => writeText(page.copy.shown).trim();

/** The page has all of the board, and the server all that was drawn on the page. */
export const isThere = ({ page }: Opened): Promise<void> =>
  vi.waitFor(() => {
    expect(page.isDone).toBe(true);
  }, PATIENCE);
/** The page has heard that there's no room. */
export const waits = ({ page }: Opened): Promise<void> =>
  vi.waitFor(() => {
    expect(page.isWaiting).toBe(true);
  }, PATIENCE);
/** All pages have what the others have, and nothing waits. */
export const agreed = (...pages: Opened[]): Promise<void> =>
  vi.waitFor(() => {
    expect(pages.map(({ page }) => page.isDone)).not.toContain(false);
    expect(new Set(pages.map(textOf)).size).toBe(1);
  }, PATIENCE);

/** The server knows that nobody is at this board any more. */
export const isEmpty = (id: string): Promise<void> =>
  vi.waitFor(() => {
    expect(boards().at(id)?.hands()).toEqual([]);
  }, PATIENCE);

/** What an open board takes, by whose that is. */
export const sharesOf = (id: string): Record<string, number> =>
  Object.fromEntries(
    [...(boards().at(id)?.shares ?? [])].map(([who, bytes]) => [who, bytes / LEAST]),
  );
export const weightOf = (id: string): number =>
  Object.values(sharesOf(id)).reduce((sum, bytes) => sum + bytes, 0);

export class SmallServer {
  private app: ApiTestApp | undefined;
  private readonly closing: (() => void)[] = [];
  private count = 0;

  /** So many small boards have room at a time. A large one gets half of that at most. */
  public async start(small: number, more: StartOptions["boards"] = {}): Promise<ApiTestApp> {
    this.app = await startTestApp({
      boards: { memory: small * LEAST, comes: 0, again: 0, ...more },
    });
    return this.app;
  }

  /** It stops, as for a deploy. The pages stay open. */
  public async stop(): Promise<void> {
    await this.app?.close();
    this.app = undefined;
  }

  /** The test is over. */
  public async end(): Promise<void> {
    for (const close of this.closing.splice(0)) close();
    await this.stop();
    vi.restoreAllMocks();
  }

  public get url(): string {
    if (this.app === undefined) throw new Error("This server doesn't run");
    return this.app.url;
  }

  /** Somebody's calls, without a page. */
  public as(userId: string): ReturnType<ApiTestApp["connect"]> {
    if (this.app === undefined) throw new Error("This server doesn't run");
    return this.app.connect(user(userId));
  }

  /** Somebody opens a page at a board. */
  public async open(id: string, userId: string): Promise<Opened> {
    const line = await Line.open(this.url);
    this.count += 1;
    const auth = { principal: user(userId) };
    const page = new BoardPage(line.url, id, `page ${String(this.count)}`, auth);
    this.closing.push(() => {
      page.close();
      line.close();
    });
    return { page, line };
  }

  /** The same, until all of the board is there. */
  public async comes(id: string, userId: string): Promise<Opened> {
    const one = await this.open(id, userId);
    await isThere(one);
    return one;
  }

  /** Somebody comes to a new board of their own. */
  public async own(userId: string): Promise<Opened & { readonly id: string }> {
    const id = await boardOf(userId);
    return { id, ...(await this.comes(id, userId)) };
  }

  /** Somebody's laptop sleeps, or the network goes away. */
  public loses({ line }: Opened): void {
    line.lead("http://127.0.0.1:9");
    line.cut();
  }
  public finds({ line }: Opened): void {
    line.lead(this.url);
  }
}
