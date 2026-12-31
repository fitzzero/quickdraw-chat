/**
 * The boards that are open on this server, and the room for them (`space.ts`).
 *
 * - **A board with somebody at it never closes.** When there's no room left, those go that nobody is at,
 *   the one first that has rested longest. Before that, each is stored.
 * - **After that, whoever wants more has to wait.** Nothing is lost by it: they ask again, and what they
 *   have drawn stays on their page. And they make no work for the others by asking.
 * - **Whoever comes back gets in before that,** in the room that is there for those who draw. Otherwise what
 *   they have drawn without a line could wait until nobody knows any more where it belongs.
 * - **A board counts as soon as somebody begins to read it.** So each time it's known how much room there is,
 *   also when many come at once, as after a deploy. But each person opens one after the other.
 */

import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { isNoRoom } from "@project/shared";
import { createServiceLogger } from "../../utils/logger.js";
import { type Db, readBoard } from "./database.js";
import { Drawing } from "./drawing.js";
import { OpenBoard, type Times } from "./open-board.js";
import { Space } from "./space.js";
import type { AskAgain, Caller, Turns } from "./turns.js";
import { type Shares, sharesOf, weightOfRow } from "./weight.js";

/** What open boards have: their times, in milliseconds, and their memory, in bytes. */
export interface Limits extends Times {
  /** Whoever has heard that there's no room, and asks again sooner than that, gets the answer only then. */
  readonly again: number;
  /** Who may come was asked when their call began. When a board takes longer than that to open, it's asked once more. */
  readonly soon: number;
  /** All of them together may take so much. */
  readonly memory: number;
}

const logger = createServiceLogger("boardService");
/** The log says so often that there's no room, in milliseconds. */
const OFTEN = 10 * 60_000;

function gone(): never {
  throw new QuickdrawError("NOT_FOUND", "This board is gone");
}

/** A board that somebody opens right now. */
interface Coming {
  readonly board: Promise<OpenBoard>;
  /** What it will take, and that it's theirs. */
  readonly shares: Shares;
}

export class OpenBoards {
  public readonly all = new Map<string, OpenBoard>();
  private readonly space: Space;
  private readonly coming = new Map<string, Coming>();
  /** What some boards take that were read and had no room, because it was more than the database could know. */
  private readonly heavier = new Map<string, number>();
  /** The last board that somebody opens right now, by their id. Their next one comes after that. */
  private readonly opening = new Map<string, Promise<OpenBoard>>();
  /** When somebody has heard last that there's no room. */
  private readonly told = new Map<string, number>();
  private logged = -Infinity;

  constructor(
    private readonly db: Db,
    private readonly limits: Limits,
    private readonly turns: Turns,
  ) {
    this.space = new Space([this.all, this.coming], limits.memory);
  }

  /** The board as its row is now, for somebody who comes. `askAgain` comes right before it opens, if that took a while. */
  public async load(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const board = this.all.get(id);
    if (board !== undefined) {
      await board.look();
      return board;
    }
    const until = performance.now() + this.limits.soon;
    const asks = async (): Promise<void> => {
      if (performance.now() > until) await askAgain();
    };
    return this.withRoom(by, () => this.afterOthers(id, by, asks));
  }

  /** Opens a board, after those that the same person opens already. So nobody keeps the others waiting with many. */
  private async afterOthers(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const { userId } = by.principal;
    // Mostly a no costs nothing at all
    this.space.refuseBoard(userId, 0, by.isBack);
    const before = this.opening.get(userId);
    const open = async (): Promise<OpenBoard> => {
      await Promise.allSettled([before]);
      await this.turns.inTurn(by, () => undefined);
      return this.open(id, by, askAgain);
    };
    const mine = open();
    this.opening.set(userId, mine);
    try {
      return await mine;
    } finally {
      if (this.opening.get(userId) === mine) this.opening.delete(userId);
    }
  }

  private async open(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const { userId } = by.principal;
    const guess = (await weightOfRow(this.db, id)) ?? gone();
    for (;;) {
      by.signal?.throwIfAborted();
      await askAgain();
      // Somebody else can have been quicker, or opens it right now. If they may not, that's their matter
      const there = this.all.get(id);
      if (there !== undefined) {
        // It can have been read before the page heard its last stroke, from another server
        await there.look();
        return there;
      }
      const coming = this.coming.get(id);
      if (coming === undefined) break;
      await Promise.allSettled([coming.board]);
    }
    const bytes = Math.max(guess, this.heavier.get(id) ?? 0);
    // Until it counts, nothing here waits, or two of them could take the same room
    this.space.refuseBoard(userId, bytes, by.isBack);
    const board = this.read(id, by, bytes);
    this.coming.set(id, { board, shares: sharesOf([], bytes, userId) });
    try {
      return await board;
    } finally {
      this.coming.delete(id);
    }
  }

  private async read(id: string, by: Caller, guess: number): Promise<OpenBoard> {
    const start = (await readBoard(this.db, id)) ?? gone();
    const drawing = this.turns.busy(by, () => new Drawing(start, this.space));
    this.weigh(id, by, guess, drawing.weight);
    const board = new OpenBoard(id, this.db, this.limits, drawing, by.principal.userId);
    // Without the boxes of a board that it can't read, each pin would seem to have lost its own
    if (!board.isLetGo) await board.talk.load();
    this.all.set(id, board);
    return board;
  }

  /**
   * A board takes so much, and the database has guessed less. It can't see how long the addresses of the boxes
   * are. So now it's asked again whether there's room, and the next time that's known before anybody reads it.
   */
  private weigh(id: string, { principal, isBack }: Caller, guess: number, bytes: number): void {
    const coming = this.coming.get(id);
    if (coming === undefined || bytes <= guess) return;
    this.heavier.set(id, bytes);
    this.coming.delete(id);
    this.space.refuseBoard(principal.userId, bytes, isBack);
    this.coming.set(id, { ...coming, shares: sharesOf([], bytes, principal.userId) });
  }

  /**
   * Does something that takes room. When there's none, it closes boards that nobody is at, one by one. When
   * that doesn't help, it throws, and whoever hears that asks again later.
   */
  public async withRoom<Answer>(
    by: Caller,
    act: () => Promise<Answer>,
    askAgain?: AskAgain,
  ): Promise<Answer> {
    const { told, limits } = this;
    const { userId } = by.principal;
    for (let hasWaited = false; ; ) {
      try {
        return await act();
      } catch (error) {
        if (!isNoRoom(error)) throw error;
        if (!(await this.closeOne())) {
          const left = (told.get(userId) ?? 0) + limits.again - Date.now();
          if (hasWaited || left <= 0) {
            told.set(userId, Date.now());
            this.log();
            throw error;
          }
          hasWaited = true;
          await pause(left, undefined, { signal: by.signal });
        }
        await askAgain?.();
      }
    }
  }

  /** Closes the board that has rested longest, if there's one at which nobody is. */
  private async closeOne(): Promise<boolean> {
    const free = [...this.all].filter(([, board]) => board.isFree());
    for (const [id, board] of free.sort(([, one], [, other]) => one.used - other.used)) {
      await board.store();
      // Somebody can have come meanwhile, or the database gave no answer
      if (!board.canGo() || this.all.get(id) !== board) continue;
      board.stop();
      this.all.delete(id);
      return true;
    }
    return false;
  }

  /** Says in the log that more memory would help. */
  private log(): void {
    const now = performance.now();
    if (now - this.logged < OFTEN) return;
    this.logged = now;
    const { memory, taken } = this.space;
    const about = { boards: this.all.size, taken: Math.round(taken), memory: Math.round(memory) };
    logger.warn(
      "The open boards have all the memory that they get, so somebody has to wait",
      about,
    );
  }

  // ── quickdraw-game:start ──
  /** This one is a guest. The server has to know that before a board opens for them. */
  public addGuest(userId: string): void {
    this.space.addGuest(userId);
  }
  // ── quickdraw-game:end ──

  /** Lets go of the boards at which nobody has been for a while. */
  public sweep(): void {
    for (const [id, board] of this.all) {
      if (!board.isOver()) continue;
      board.stop();
      this.all.delete(id);
    }
    // Somebody can have made them smaller since then
    this.heavier.clear();
    // ── quickdraw-game:start ──
    const here = [...this.all.values()].flatMap((board) => board.hands().map(({ by }) => by.id));
    this.space.forgetGuests(here, this.limits.open);
    // ── quickdraw-game:end ──
    const now = Date.now();
    for (const [who, when] of this.told) if (when + this.limits.again < now) this.told.delete(who);
  }
}
