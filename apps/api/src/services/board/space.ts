/**
 * The part of the server's memory that all open boards have together, and who can have how much of it
 * (`weight.ts` counts that).
 *
 * There's always something left for others: whoever has more than a quarter waits once only a quarter is
 * free. That one is for everybody else. They open boards until nothing is left, and what they draw goes
 * on a little longer than that. Then they wait, too.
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

const HELPS = "It helps to close another one that you have open. Otherwise try again in a minute.";
const NO_BOARD = `The server has no room for this board right now. ${HELPS}`;
const NO_MORE = `The server has no room for more on this board right now. ${HELPS}`;

export class Space {
  constructor(
    private readonly open: ReadonlyMap<string, { readonly shares: Shares }>,
    /** What all open boards may take together, in bytes. */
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
    if (this.open.size === 0 || all + Math.max(LEAST, bytes) <= most * this.memory) return;
    throw new QuickdrawError("CONFLICT", NO_BOARD, NO_ROOM);
  }

  /** Throws when somebody has to wait before anything more of theirs comes to one. */
  public refuseMore(by: string): void {
    const { all, own } = this.count(by);
    const most = own > OWN * this.memory ? 1 - OWN : 1 + OWN;
    if (all > most * this.memory) throw new QuickdrawError("CONFLICT", NO_MORE, NO_ROOM);
  }

  private count(by: string): { readonly all: number; readonly own: number } {
    let [all, own] = [0, 0];
    for (const { shares } of this.open.values()) {
      for (const bytes of shares.values()) all += bytes;
      own += shares.get(by) ?? 0;
    }
    return { all, own };
  }
}
