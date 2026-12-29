/**
 * The open boards of one server, in its memory. A board is read once, when the
 * first page comes, and let go when nobody has been there for a while. What
 * happens in between is in `open-board.ts`.
 *
 * All of them together have so much room (`size.ts`), and those of one person a
 * part of it. When there's none left, a board goes that nobody needs right now,
 * the one first that nobody has touched for longest. Then the others let go of
 * their last strokes. And when that isn't enough, whoever wants to open one more
 * hears that they have to wait.
 */

import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Word } from "@fitzzero/quickdraw-ui/board";
import { boardContract, KNOCK_LASTS } from "@project/shared";
import { allowedOriginsFromEnv } from "../../auth/config.js";
import { type AppPrincipal, qd } from "../../quickdraw.js";
import { Doors, type DoorTimes } from "./doors.js";
import { wordsIn } from "./matters.js";
import { newQueue } from "./database.js";
import { type Db, OpenBoard, readBoard, type Times } from "./open-board.js";
import { memoryForBoards } from "./size.js";

/** How much room there is for open boards, in bytes. */
interface Space {
  readonly room: number;
}
type Options = Times & DoorTimes & Space;

const TIMES: Times & DoorTimes = {
  rest: 1_000,
  latest: 5_000,
  open: 10 * 60_000,
  spare: 10_000,
  visit: 60_000,
  hears: 5_000,
  quiet: 2_500,
  still: 30_000,
  // less than the 100 seconds after which Cloudflare cuts a call, and than the time limit of `wait`
  wait: 50_000,
  knock: KNOCK_LASTS,
  refused: 60 * 60_000,
};
/** The open boards of one person have a part of the room, and so do the last strokes of one board. */
const PART = 1 / 4;
const [YOURS, ALL] = [
  "The boards that you have open are as large as those of one person can be. Close one of them first, or wait a few minutes.",
  "So many boards are open right now that the server has no room for another one. That can take a few minutes.",
];
/** How many times longer somebody waits than their last stroke kept the server busy. */
const WAITS = 10;

const knocks = qd.stream(boardContract, "knocks");

/** Where people see a board, for an agent to tell its person. The first allowed origin is the web app's. */
export const addressOf = (id: string): string =>
  `${String(allowedOriginsFromEnv()[0])}/experimental/board/${id}`;

class Boards {
  /** Who would like to come in. */
  public readonly doors: Doors;
  private readonly open = new Map<string, OpenBoard>();
  private readonly opening = new Map<string, Promise<OpenBoard>>();
  /** One board after the other, so two that open at once can't both have the last room. */
  private readonly inOrder = newQueue();
  /** Until when somebody waits. */
  private readonly waiting = new Map<string, number>();
  private readonly sweep: ReturnType<typeof setInterval>;
  private isClosed = false;

  constructor(
    private readonly db: Db,
    private readonly times: Options,
  ) {
    this.doors = new Doors(times, (id, people) => {
      knocks.push(id, { people });
    });
    this.sweep = setInterval(() => {
      this.doors.sweep();
      for (const [id, board] of this.open) if (board.isOver()) this.open.delete(id);
      const now = performance.now();
      for (const [who, until] of this.waiting) if (until < now) this.waiting.delete(who);
    }, times.open / 10);
    this.sweep.unref();
  }

  /** The board, if it's open. No board is, once the server stops. */
  public at(id: string): OpenBoard | undefined {
    return this.isClosed ? undefined : this.open.get(id);
  }

  /** The board as its row is now, for a page that comes, and the person whose page it is. */
  public async load(id: string, by?: string): Promise<OpenBoard> {
    const board = this.open.get(id);
    if (board !== undefined) {
      board.touch();
      await board.look();
      return board;
    }
    const opening = this.opening.get(id) ?? this.inOrder(() => this.read(id, by));
    this.opening.set(id, opening);
    try {
      return await opening;
    } finally {
      this.opening.delete(id);
    }
  }

  private async read(id: string, by: string | undefined): Promise<OpenBoard> {
    const start = await readBoard(this.db, id);
    if (start === undefined) throw new QuickdrawError("NOT_FOUND", "This board is gone");
    const isTooMuch = (bytes: number): boolean => this.isTooMuch(bytes);
    const board = new OpenBoard(id, this.db, this.times, start, { by, isTooMuch });
    try {
      await board.talk.load();
      if (by !== undefined) {
        await this.makeRoom(board, () => this.all().filter((one) => one.isOf(by)), PART, YOURS);
      }
      await this.makeRoom(board, () => this.all(), 1, ALL);
    } catch (error) {
      board.stop();
      throw error;
    }
    this.open.set(id, board);
    return board;
  }

  /** The open boards, the one first that nobody has touched for longest. */
  private all(): OpenBoard[] {
    return [...this.open.values()].sort((one, other) => one.untouched - other.untouched);
  }

  /** Whether the last strokes of a board are too much: for any board, or as long as so many others are open. */
  private isTooMuch(bytes: number): boolean {
    const { room } = this.times;
    if (bytes > PART * room) return true;
    const weight = (): number => this.all().reduce((sum, one) => sum + one.weight, 0);
    return bytes > room / Math.max(1, this.open.size) && weight() > room;
  }

  /**
   * Makes room for one more board among these, which have a part of all the room. Throws when
   * that can't be done. A board by itself always has room.
   */
  private async makeRoom(
    board: OpenBoard,
    others: () => OpenBoard[],
    part: number,
    why: string,
  ): Promise<void> {
    const isRoom = (): boolean => {
      const all = others();
      const weight = all.reduce((sum, one) => sum + one.weight, board.weight);
      return all.length === 0 || weight <= part * this.times.room;
    };
    for (const one of others()) {
      if (isRoom()) return;
      if (one.isSpare && (await one.close())) this.open.delete(one.id);
    }
    for (const one of others()) {
      if (isRoom()) return;
      await one.lighten();
    }
    if (!isRoom()) throw new QuickdrawError("RATE_LIMITED", why);
  }

  /** The last words of a thread. Each word is stored before anybody hears it, so the board needn't be open. */
  public words(id: string, thread: string): Promise<Word[]> {
    return wordsIn(this.db, id, thread);
  }

  /**
   * Draws once it's somebody's turn. A stroke takes less than a millisecond, but
   * hundreds of changes on a big page can take a second, and the server does
   * nothing else meanwhile. So whoever draws gets a tenth of its time at most,
   * and waits for the next stroke. It goes by person, since anybody can enter
   * under a new page name, and an agent has a turn of its own.
   *
   * After each wait it calls `askAgain`, which throws when somebody may not draw
   * any more. That takes a while, so the turn may be somebody else's by then.
   * `draw` is never async: with a pause in it, all who wait would get through.
   */
  public async inTurn<Answer>(
    { principal, signal }: { principal: AppPrincipal; signal: AbortSignal },
    draw: () => Answer,
    askAgain?: () => Promise<void>,
  ): Promise<Answer> {
    const who = `${principal.kind}:${principal.userId}`;
    const left = (): number => (this.waiting.get(who) ?? 0) - performance.now();
    for (let wait = left(); wait > 0; wait = left()) {
      await pause(wait, undefined, { signal });
      await askAgain?.();
    }
    const from = performance.now();
    try {
      return draw();
    } finally {
      const now = performance.now();
      this.waiting.set(who, now + WAITS * (now - from));
    }
  }

  /** The agents of this person leave every board at once, or only those with this key. */
  public sendAway(userId: string, key?: string): void {
    for (const board of this.open.values()) board.agents.sendAway(userId, key);
  }

  /**
   * Takes no stroke any more, and stores every open board. A server does that
   * before it closes, which can take longer than whoever stops it waits. So
   * everything that was answered is stored, and a page keeps for the next server
   * what it draws meanwhile.
   */
  public async close(): Promise<void> {
    this.isClosed = true;
    clearInterval(this.sweep);
    const open = [...this.open.values()];
    for (const board of open) board.stop();
    await Promise.all(open.map((board) => board.store()));
  }
}

let current: Boards | undefined;

/**
 * Makes the open boards of a server. Each server makes its own when it starts,
 * and the service uses those that were made last. So a server that starts again
 * in the same process, as in the tests, finds its boards in the database only.
 */
export function createBoards(db: Db, options: Partial<Options> = {}): Boards {
  current = new Boards(db, { ...TIMES, room: memoryForBoards(), ...options });
  return current;
}

/** The open boards of the server that runs. */
export function boards(): Boards {
  if (current === undefined) {
    throw new QuickdrawError("INTERNAL", "This server has no boards: it never called createBoards");
  }
  return current;
}
