/**
 * The boards that are open on this server, and the room for them (`space.ts`).
 *
 * - **A board with somebody at it never closes.** When there's no room left, those go that nobody is at,
 *   the one first that has rested longest. Before that, each is stored.
 * - **After that, whoever wants more has to wait.** Nothing is lost by it: they ask again, and what they
 *   have drawn stays on their page. And they make no work for the others by asking.
 * - **One board opens after the other,** so each time it's known how much room there is.
 */

import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { isNoRoom } from "@project/shared";
import { createServiceLogger } from "../../utils/logger.js";
import { type Db, newQueue, readBoard } from "./database.js";
import { Drawing } from "./drawing.js";
import { OpenBoard, type Times } from "./open-board.js";
import { Space } from "./space.js";
import type { AskAgain, Caller, Turns } from "./turns.js";
import { weightOfRow } from "./weight.js";

/** What open boards have: their times, in milliseconds, and their memory, in bytes. */
export interface Limits extends Times {
  /** Whoever has heard that there's no room, and asks again sooner than that, gets the answer only then. */
  readonly again: number;
  /** All of them together may take so much. */
  readonly memory: number;
}

const logger = createServiceLogger("boardService");
/** The log says so often that there's no room, in milliseconds. */
const OFTEN = 10 * 60_000;

function gone(): never {
  throw new QuickdrawError("NOT_FOUND", "This board is gone");
}

export class OpenBoards {
  public readonly all = new Map<string, OpenBoard>();
  private readonly space: Space;
  private readonly inOrder = newQueue();
  /** The last board that somebody opens right now, by their id. The next one comes after that. */
  private readonly opening = new Map<string, Promise<OpenBoard>>();
  /** When somebody has heard last that there's no room. */
  private readonly told = new Map<string, number>();
  private logged = -Infinity;

  constructor(
    private readonly db: Db,
    private readonly limits: Limits,
    private readonly turns: Turns,
  ) {
    this.space = new Space(this.all, limits.memory);
  }

  /** The board as its row is now, for somebody who comes. `askAgain` comes right before it opens. */
  public async load(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const board = this.all.get(id);
    if (board === undefined) return this.withRoom(by, () => this.afterOthers(id, by, askAgain));
    await board.look();
    return board;
  }

  /** Opens a board, after those that the same person opens already. So nobody keeps the others waiting with many. */
  private async afterOthers(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
    const { userId } = by.principal;
    // Mostly a no costs nothing at all
    this.space.refuseBoard(userId, 0);
    const before = this.opening.get(userId);
    const open = async (): Promise<OpenBoard> => {
      await Promise.allSettled([before]);
      await this.turns.inTurn(by, () => undefined);
      return this.inOrder(async () => {
        by.signal?.throwIfAborted();
        await askAgain();
        // Somebody else can have been quicker
        return this.all.get(id) ?? this.open(id, by);
      });
    };
    const mine = open();
    this.opening.set(userId, mine);
    try {
      return await mine;
    } finally {
      if (this.opening.get(userId) === mine) this.opening.delete(userId);
    }
  }

  private async open(id: string, by: Caller): Promise<OpenBoard> {
    const { userId } = by.principal;
    this.space.refuseBoard(userId, (await weightOfRow(this.db, id)) ?? gone());
    const start = (await readBoard(this.db, id)) ?? gone();
    const board = this.turns.busy(by, () => {
      const drawing = new Drawing(start, this.space);
      return new OpenBoard(id, this.db, this.limits, drawing, userId);
    });
    // Without the boxes of a board that it can't read, each pin would seem to have lost its own
    if (!board.isLetGo) await board.talk.load();
    this.all.set(id, board);
    return board;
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

  /** Lets go of the boards at which nobody has been for a while. */
  public sweep(): void {
    for (const [id, board] of this.all) {
      if (!board.isOver()) continue;
      board.stop();
      this.all.delete(id);
    }
    const now = Date.now();
    for (const [who, when] of this.told) if (when + this.limits.again < now) this.told.delete(who);
  }
}
