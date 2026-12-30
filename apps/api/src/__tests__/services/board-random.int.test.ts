// Everything at once, and at random: more open boards than the server has room for, lines that break for a moment
// or for longer than a board waits, pages that close, and a server that starts again in the middle. In the end,
// every box that somebody has drawn has to be on its board, once, or they have read why it isn't.

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room } from "@fitzzero/quickdraw-ui/board";
import { afterEach, expect, it, vi } from "vitest";
import { writeRow } from "../utils/other-server.js";
import {
  boardOf,
  drawingOf,
  HOME,
  inHome,
  type Opened,
  pageOf,
  pause,
  people,
  SmallServer,
} from "../utils/small-server.js";

const server = new SmallServer();
afterEach(() => server.end());

/**
 * Each board takes more than a quarter of that from the start, so three of them have room at a time, and then
 * whoever has opened one can't draw on. One that nobody comes back to closes after 300 ms.
 */
const [MEMORY, TIMES] = [4.4, { open: 300, comes: 100, rest: 50, latest: 200 }];
/** Two pages with so many boxes stand on each. */
const MANY = 325;
const LASTS = 6_000;

/** Numbers that look like any, and are the same in each run. */
function numbers(seed: number): (most: number) => number {
  let last = seed;
  return (most) => {
    last = (last * 48_271) % 2_147_483_647;
    return last % most;
  };
}

/** Somebody at a page. They draw, lose their line, and go on to another board once all of theirs has arrived. */
class Somebody {
  private one: Opened | undefined;
  private board = "";
  private isAway = false;
  /** Their line is there again after that. */
  private back = Promise.resolve();
  private mine: string[] = [];
  /** How often they saw that what they had drawn waits for room. */
  public waited = 0;

  constructor(
    private readonly userId: string,
    private readonly name: string,
    /** What has to be on each board in the end. */
    private readonly drawn: ReadonlyMap<string, Set<string>>,
    private readonly next: (most: number) => number,
  ) {}

  public async lives(until: number): Promise<void> {
    for (let k = 0; performance.now() < until; k += 1) {
      this.one ??= await this.opens();
      await pause(20 + this.next(150));
      if (this.one.page.isWaiting && this.one.page.wire.hasUnsent) this.waited += 1;
      const does = this.next(10);
      if (does < 6) this.draws(this.one, `${this.name}x${String(k)}`);
      else if (does < 8) this.loses(this.one);
      else if (!this.isAway && this.hasSentAll(this.one)) {
        this.isRefused(this.one);
        this.one.page.close();
        this.one = undefined;
      }
    }
    await this.back;
  }

  /** A server is there that has room for all. Whatever waits arrives now. */
  public async ends(): Promise<void> {
    if (this.one === undefined) return;
    server.finds(this.one);
    const { page } = this.one;
    await vi.waitFor(() => {
      expect(page.isDone).toBe(true);
    }, 40_000);
    this.isRefused(this.one);
  }

  private async opens(): Promise<Opened> {
    const all = [...this.drawn.keys()];
    this.board = all[this.next(all.length)] ?? "";
    this.mine = [];
    return server.open(this.board, this.userId);
  }

  private hasSentAll({ page }: Opened): boolean {
    return page.isDone && !page.wire.hasUnsent;
  }

  /** A board only gets so large. Whoever has read that knows that what they have drawn isn't there. */
  private isRefused({ page }: Opened): void {
    expect(page.said.filter((one) => !one.startsWith("That's too much for this board"))).toEqual(
      [],
    );
    expect(page.said).toHaveLength(page.refusals.length);
    for (const one of page.refusals.flatMap(({ changes }) => changes)) {
      if (one.do !== "add") throw new Error("To take something away always works");
      this.drawn.get(this.board)?.delete([one.into, one.box.name].filter(Boolean).join("."));
    }
  }

  private loses(one: Opened): void {
    if (this.isAway) return;
    this.isAway = true;
    server.loses(one);
    this.back = this.comesBack(one, this.next(3) === 0 ? 300 + this.next(900) : this.next(200));
  }

  private async comesBack(one: Opened, after: number): Promise<void> {
    await pause(after);
    // In the middle of a deploy, there's no server for a moment
    await vi.waitFor(() => {
      server.finds(one);
    }, 10_000);
    this.isAway = false;
  }

  private draws({ page }: Opened, name: string): void {
    // As long as the board hasn't come, nobody can draw on it
    if (page.copy.shown.boxes.length === 0) return;
    const last = this.next(6) === 0 ? this.mine.pop() : undefined;
    const isLarge = this.next(8) === 0;
    const here = this.drawn.get(this.board);
    if (last !== undefined) {
      page.draw([{ do: "remove", box: last }]);
      here?.delete(last);
      return;
    }
    const stroke: Change = isLarge ? pageOf(name, 25) : inHome(name);
    page.draw([stroke]);
    this.mine.push(isLarge ? name : `Home.${name}`);
    here?.add(isLarge ? name : `Home.${name}`);
  }
}

/** The pages in a drawing, and the boxes on its page Home. */
const boxesIn = (drawing: string): string[] =>
  drawing.split("\n\n").flatMap((part) => {
    const [page = "", ...boxes] = part.trim().split("\n");
    const name = page.split(":")[0] ?? "";
    return name === "Home" ? boxes.map((box) => `Home.${box.trim()}`) : [name];
  });

it.each([1, 2])("whatever comes together, no drawing gets lost (%i)", async (seed) => {
  const next = numbers(seed * 7_919);
  await server.start(MEMORY, TIMES);
  const everybody = await people("Ada", "Ben", "Cleo", "Dan", "Eve");
  const [owner = "", ...others] = everybody;
  const mayDraw = Object.fromEntries(others.map((one) => [one, "Moderate"] as const));
  const drawn = new Map<string, Set<string>>();
  for (let k = 0; k < 5; k += 1) {
    const id = await boardOf(owner, mayDraw);
    const room = new Room(undefined, Date.now);
    const changes = [HOME, pageOf("Old", MANY), pageOf("Older", MANY)];
    room.take({ id: "first", page: "first", at: 0, changes }, { id: owner, name: "Ada" });
    await writeRow(id, room.start());
    drawn.set(id, new Set(["Old", "Older"]));
  }
  const until = performance.now() + LASTS;
  const all = [...everybody, ...everybody].map(
    (one, k) => new Somebody(one, `P${String(k)}`, drawn, next),
  );
  const lives = Promise.all(all.map((one) => one.lives(until)));
  await pause(LASTS / 2);
  await server.stop();
  await server.start(MEMORY, TIMES);
  await lives;

  await server.stop();
  await server.start(1_000, TIMES);
  await Promise.all(all.map((one) => one.ends()));
  await server.stop();
  for (const [id, boxes] of drawn) {
    expect(boxesIn(await drawingOf(id)).sort()).toEqual([...boxes].sort());
  }
  // Otherwise nothing of that was tried
  expect([...drawn.values()].reduce((sum, { size }) => sum + size, 0)).toBeGreaterThan(50);
  expect(all.reduce((sum, { waited }) => sum + waited, 0)).toBeGreaterThan(5);
});
