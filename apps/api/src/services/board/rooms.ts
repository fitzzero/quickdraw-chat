/**
 * The open boards of one server, in its memory. A board is read once, when the
 * first page comes, and let go when nobody has been there for a while. What
 * happens in between is in `open-board.ts`.
 */

import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Word } from "@fitzzero/quickdraw-ui/board";
import { boardContract, KNOCK_LASTS } from "@project/shared";
import { allowedOriginsFromEnv } from "../../auth/config.js";
import { type AppPrincipal, qd } from "../../quickdraw.js";
import { type Db, readBoard } from "./database.js";
import { Doors, type DoorTimes } from "./doors.js";
import { wordsIn } from "./matters.js";
import { OpenBoard, type Times } from "./open-board.js";

const TIMES: Times & DoorTimes = {
  rest: 1_000,
  latest: 5_000,
  open: 10 * 60_000,
  visit: 60_000,
  hears: 5_000,
  quiet: 2_500,
  still: 30_000,
  // less than the 100 seconds after which Cloudflare cuts a call, and than the time limit of `wait`
  wait: 50_000,
  knock: KNOCK_LASTS,
  refused: 60 * 60_000,
};
/** How many times longer somebody waits than their last stroke kept the server busy. */
const WAITS = 10;

const knocks = qd.stream(boardContract, "knocks");

/** Where people see a board, for an agent to tell its person. The first allowed origin is the web app's. */
export const addressOf = (id: string): string =>
  `${String(allowedOriginsFromEnv()[0])}/board/${id}`;

class Boards {
  /** Who would like to come in. */
  public readonly doors: Doors;
  private readonly open = new Map<string, OpenBoard>();
  private readonly opening = new Map<string, Promise<OpenBoard>>();
  /** Until when somebody waits. */
  private readonly waiting = new Map<string, number>();
  private readonly sweep: ReturnType<typeof setInterval>;
  private isClosed = false;

  constructor(
    private readonly db: Db,
    private readonly times: Times & DoorTimes,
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

  /** The board as its row is now, for a page that comes. */
  public async load(id: string): Promise<OpenBoard> {
    const board = this.open.get(id);
    if (board !== undefined) {
      await board.look();
      return board;
    }
    const opening = this.opening.get(id) ?? this.read(id);
    this.opening.set(id, opening);
    try {
      return await opening;
    } finally {
      this.opening.delete(id);
    }
  }

  private async read(id: string): Promise<OpenBoard> {
    const start = await readBoard(this.db, id);
    if (start === undefined) throw new QuickdrawError("NOT_FOUND", "This board is gone");
    const board = new OpenBoard(id, this.db, this.times, start);
    // Without the boxes of a board that it can't read, each pin would seem to have lost its own
    if (!board.isLetGo) await board.talk.load();
    this.open.set(id, board);
    return board;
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
   * any more, and looks whether another server has drawn meanwhile. That takes a
   * while, so the turn may be somebody else's by then.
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
    for (const board of open) {
      board.agents.stop();
      board.talk.stop();
    }
    await Promise.all(open.map((board) => board.store()));
  }
}

let current: Boards | undefined;

/**
 * Makes the open boards of a server. Each server makes its own when it starts,
 * and the service uses those that were made last. So a server that starts again
 * in the same process, as in the tests, finds its boards in the database only.
 */
export function createBoards(db: Db, times: Partial<Times & DoorTimes> = {}): Boards {
  current = new Boards(db, { ...TIMES, ...times });
  return current;
}

/** The open boards of the server that runs. */
export function boards(): Boards {
  if (current === undefined) {
    throw new QuickdrawError("INTERNAL", "This server has no boards: it never called createBoards");
  }
  return current;
}
