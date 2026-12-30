/**
 * The part of the server's memory that all open boards have together, and who can have how much of it
 * (`weight.ts` counts that).
 *
 * One person alone never gets all of it: whoever has more than a quarter waits once only a quarter is free.
 * That one is for everybody else. They open boards until nothing is left, and what they draw goes on a little
 * longer than that. Then they wait, too.
 *
 * What only takes something away goes through for longer. But a board keeps that for a while, so somebody who
 * has taken away thousands of things, one by one, waits as well in the end.
 */

import { getHeapStatistics } from "node:v8";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { NO_ROOM } from "@project/shared";
import { MOST_BYTES } from "./size.js";
import { LEAST, type Shares } from "./weight.js";

/** So many bytes are for open boards: a third of what Node lets the server have. */
export const memoryForBoards = (): number => getHeapStatistics().heap_size_limit / 3;

/** So much of it one person can have before they wait for others. */
const OWN = 1 / 4;
/** With what only takes something away, one person can have so much of it, and all together so much. */
const [MOST_OWN, MOST] = [7 / 8, 3 / 2];

const HELPS = "It helps to close another one that you have open. Otherwise try again in a minute.";
const NO_BOARD = `The server has no room for this board right now. ${HELPS}`;
const NO_MORE = `The server has no room for more on this board right now. ${HELPS}`;

function noMore(): never {
  throw new QuickdrawError("CONFLICT", NO_MORE, NO_ROOM);
}

/** For each open board, a count is good for so many milliseconds. That's ten times as long as it takes. */
const LASTS = 0.005;

export class Space {
  /** What all boards took when they were counted last, */
  private all = 0;
  /** what of that was whose, */
  private readonly own = new Map<string, number>();
  /** how many there were, */
  private boards = 0;
  /** and until when that is good. */
  private until = 0;

  constructor(
    /** The boards that are open, and those that somebody opens right now. */
    private readonly open: readonly ReadonlyMap<string, { readonly shares: Shares }>[],
    /** What all of them may take together, in bytes. */
    public readonly memory: number,
  ) {}

  /** What a single one may take. */
  public get forOne(): number {
    return Math.min(MOST_BYTES, this.memory / 2);
  }

  /** What all of them take right now. */
  public get taken(): number {
    return this.count("").all;
  }

  /** Throws when somebody has to wait before one more opens that takes so many bytes. */
  public refuseBoard(by: string, bytes: number): void {
    const { all, own } = this.count(by);
    const most = own > OWN * this.memory ? 1 - OWN : 1;
    // With none open, nobody could make room for it
    if (this.boards === 0 || all + Math.max(LEAST, bytes) <= most * this.memory) return;
    throw new QuickdrawError("CONFLICT", NO_BOARD, NO_ROOM);
  }

  /** Throws when somebody has to wait before anything more of theirs comes to one. */
  public refuseMore(by: string): void {
    const { all, own } = this.count(by);
    const most = own > OWN * this.memory ? 1 - OWN : 1 + OWN;
    if (all > most * this.memory) noMore();
  }

  /**
   * The same for what only takes something away from a board. What stands on that one (`there`) doesn't count
   * here, or nobody could make a large one smaller. But a page sends one stroke after the other. So while one
   * waits there, somebody can only make room from another page.
   */
  public refuseLess(by: string, there: number): void {
    const { all, own } = this.count(by);
    if (own - there > MOST_OWN * this.memory || all - there > MOST * this.memory) noMore();
  }

  /**
   * What all of them take, and what of that is somebody's. With thousands of boards, nobody counts that anew
   * for each stroke. So it takes a tenth of the server's time at most, however many are open.
   */
  private count(by: string): { readonly all: number; readonly own: number } {
    const now = performance.now();
    const boards = this.open.reduce((sum, { size }) => sum + size, 0);
    if (now >= this.until || boards !== this.boards) {
      [this.all, this.boards, this.until] = [0, boards, now + LASTS * boards];
      this.own.clear();
      for (const some of this.open) for (const { shares } of some.values()) this.add(shares);
    }
    return { all: this.all, own: this.own.get(by) ?? 0 };
  }

  private add(shares: Shares): void {
    for (const [who, bytes] of shares) {
      this.all += bytes;
      this.own.set(who, (this.own.get(who) ?? 0) + bytes);
    }
  }
}
