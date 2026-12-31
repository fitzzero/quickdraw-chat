/**
 * The boards of one server, in its memory. A board is read once, when the first
 * page comes, and let go when nobody has been there for a while (`open-boards.ts`).
 * What happens in between is in `open-board.ts`.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { allowedOriginsFromEnv } from "@fitzzero/quickdraw-core/server/app";
import { boardContract, KNOCK_LASTS } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { Doors, type DoorTimes } from "./doors.js";
import { wordsIn } from "./matters.js";
import type { Db, OpenBoard } from "./open-board.js";
import { type Limits, OpenBoards } from "./open-boards.js";
import { memoryForBoards } from "./space.js";
import { type AskAgain, type Caller, Turns } from "./turns.js";

const LIMITS: Omit<Limits & DoorTimes, "memory"> = {
  rest: 1_000,
  latest: 5_000,
  open: 10 * 60_000,
  comes: 10_000,
  // less than the 5 seconds after which a page asks again
  again: 4_000,
  soon: 200,
  visit: 60_000,
  hears: 5_000,
  quiet: 2_500,
  still: 30_000,
  // less than the 100 seconds after which Cloudflare cuts a call, and than the time limit of `wait`
  wait: 50_000,
  knock: KNOCK_LASTS,
  refused: 60 * 60_000,
};

const knocks = qd.stream(boardContract, "knocks");

/** Where people see a board, for an agent to tell its person. The first allowed origin is the web app's. */
export const addressOf = (id: string): string =>
  `${String(allowedOriginsFromEnv()[0])}/board/${id}`;

class Boards {
  /** Who would like to come in. */
  public readonly doors: Doors;
  private readonly open: OpenBoards;
  private readonly turns = new Turns();
  private readonly sweep: ReturnType<typeof setInterval>;
  private isClosed = false;

  constructor(
    private readonly db: Db,
    limits: Limits & DoorTimes,
  ) {
    this.open = new OpenBoards(db, limits, this.turns);
    this.doors = new Doors(limits, (id, people) => {
      knocks.push(id, { people });
    });
    this.sweep = setInterval(() => {
      for (const one of [this.doors, this.open, this.turns]) one.sweep();
    }, limits.open / 10);
    this.sweep.unref();
  }

  /** The board, if it's open. No board is, once the server stops. */
  public at(id: string): OpenBoard | undefined {
    return this.isClosed ? undefined : this.open.all.get(id);
  }

  /**
   * The board as its row is now, for a page that comes. When there's no room for it, that throws
   * (`isNoRoom`), later for one that comes back (`by.isBack`). It can take a while until one opens. Then
   * `askAgain` comes right before that.
   */
  public load(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    return this.open.load(id, by, askAgain);
  }

  /** The same for somebody who is mostly there already, so nobody has asked for their name. */
  public opens(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const opens = (): Promise<OpenBoard> => this.load(id, by, askAgain);
    // ── quickdraw-game:start ──
    if (this.at(id) === undefined) return this.nameOf(by.principal.userId).then(opens);
    // ── quickdraw-game:end ──
    return opens();
  }

  /**
   * What somebody is called who comes.
   * ── quickdraw-game:start ──
   * All guests share their room for open boards. So this comes before a board opens for somebody.
   * ── quickdraw-game:end ──
   */
  public async nameOf(userId: string): Promise<string | null | undefined> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        // ── quickdraw-game:start ──
        isGuest: true,
        // ── quickdraw-game:end ──
      },
    });
    // ── quickdraw-game:start ──
    if (user?.isGuest === true) this.open.addGuest(userId);
    // ── quickdraw-game:end ──
    return user?.name;
  }

  /** The last words of a thread. Each word is stored before anybody hears it, so the board needn't be open. */
  public words(id: string, thread: string): ReturnType<typeof wordsIn> {
    return wordsIn(this.db, id, thread);
  }

  /** Says something at a board, if there's room for it. */
  public say<Answer>(by: Caller, say: () => Promise<Answer>, askAgain: AskAgain): Promise<Answer> {
    return this.open.withRoom(by, say, askAgain);
  }

  /**
   * Draws something, once it's somebody's turn, and if there's room for it. `askAgain` also looks whether
   * another server has drawn meanwhile. `letters` says how long the stroke is that waits.
   */
  public inTurn<Answer>(
    by: Caller,
    draw: () => Answer,
    askAgain?: AskAgain,
    letters = 0,
  ): Promise<Answer> {
    const inTurn = (): Promise<Answer> => this.turns.inTurn(by, draw, askAgain);
    return this.turns.keep(by, letters, () => this.open.withRoom(by, inTurn, askAgain));
  }

  /** The agents of this person leave every board at once, or only those with this key. */
  public sendAway(userId: string, key?: string): void {
    for (const board of this.open.all.values()) board.agents.sendAway(userId, key);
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
    const open = [...this.open.all.values()];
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
export function createBoards(db: Db, limits: Partial<Limits & DoorTimes> = {}): Boards {
  current = new Boards(db, { memory: memoryForBoards(), ...LIMITS, ...limits });
  return current;
}

/** The open boards of the server that runs. */
export function boards(): Boards {
  if (current === undefined) {
    throw new QuickdrawError("INTERNAL", "This server has no boards: it never called createBoards");
  }
  return current;
}
