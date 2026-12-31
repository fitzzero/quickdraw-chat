/**
 * The part of the server's memory that all open boards have together, and who can have how much of it
 * (`weight.ts` counts that).
 *
 * One person alone never gets all of it: whoever has more than a quarter waits once only a quarter is free.
 * That one is for everybody else. They open boards until nothing is left, and what they draw goes on a little
 * longer than that. Then they wait, too.
 *
 * Nor do two people together: an eighth stays free of what they have, so whoever has no board open yet gets in.
 * ── quickdraw-game:start ──
 * All guests together count as one person, because anybody can be as many guests as they like. And they never
 * open boards in the last quarter.
 * ── quickdraw-game:end ──
 *
 * Whoever comes back to a board has something there that may be on their page only. So they get in for as long as
 * others draw on, and wait only when that room is gone as well, or when they have more than a quarter themselves.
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
/** So much of it any two people leave to all others. Who has less than that isn't one of two who take it all. */
const LEFT = 1 / 8;
/** With what only takes something away, one person can have so much of it, and all together so much. */
const [MOST_OWN, MOST] = [7 / 8, 3 / 2];

const HELPS = "It helps to close another one that you have open. Otherwise try again in a minute.";
const NO_BOARD = `The server has no room for this board right now. ${HELPS}`;
const NO_MORE = `The server has no room for more on this board right now. ${HELPS}`;

function noMore(): never {
  throw new QuickdrawError("CONFLICT", NO_MORE, NO_ROOM);
}

// ── quickdraw-game:start ──
/** Whose all is that guests have. No account has this id. */
const GUESTS = "guests";
// ── quickdraw-game:end ──

/** For each open board, a count is good for so many milliseconds. That's ten times as long as it takes. */
const LASTS = 0.005;

export class Space {
  /** What all boards took when they were counted last, */
  private all = 0;
  /** what of that was whose, */
  private readonly own = new Map<string, number>();
  /** who of them had most, and who came after that, */
  private largest: readonly (readonly [who: string, bytes: number])[] = [];
  /** how many there were, */
  private boards = 0;
  /** and until when that is good. */
  private until = 0;
  // ── quickdraw-game:start ──
  /** Those who are guests, and when the server has heard that last. */
  private readonly guests = new Map<string, number>();
  // ── quickdraw-game:end ──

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

  // ── quickdraw-game:start ──
  /** This one is a guest, so from now on all that they have counts together with what the others have. */
  public addGuest(userId: string): void {
    // What was counted before that has them as somebody else
    if (!this.guests.has(userId)) this.until = 0;
    this.guests.set(userId, Date.now());
  }

  /** Forgets guests who aren't `here`, have nothing on an open board, and weren't heard of for so many milliseconds. */
  public forgetGuests(here: Iterable<string>, after: number): void {
    const stay = new Set(here);
    for (const some of this.open) {
      for (const { shares } of some.values()) for (const who of shares.keys()) stay.add(who);
    }
    const now = Date.now();
    for (const [who, heard] of this.guests) {
      if (stay.has(who)) this.guests.set(who, now);
      else if (now - heard > after) this.guests.delete(who);
    }
  }
  // ── quickdraw-game:end ──

  /**
   * Throws when somebody has to wait before one more opens that takes so many bytes. `isBack` says that their
   * page has been at this board before.
   */
  public refuseBoard(by: string, bytes: number, isBack = false): void {
    const { all, own, two } = this.count(by);
    const more = Math.max(LEAST, bytes);
    let most = isBack ? 1 + OWN : 1;
    // ── quickdraw-game:start ──
    if (!isBack && this.guests.has(by)) most = 1 - OWN;
    // ── quickdraw-game:end ──
    if (own > OWN * this.memory) most = 1 - OWN;
    // The first small one of somebody always counts as one of a newcomer
    const isOneOfTwo = !isBack && (own > 0 || bytes > LEFT * this.memory);
    const isTooMuch = isOneOfTwo && two + more > (1 - LEFT) * this.memory;
    // With none open, nobody could make room for it
    if (this.boards === 0 || (!isTooMuch && all + more <= most * this.memory)) return;
    throw new QuickdrawError("CONFLICT", NO_BOARD, NO_ROOM);
  }

  /** Throws when somebody has to wait before anything more of theirs comes to one. */
  public refuseMore(by: string): void {
    const { all, own, two } = this.count(by);
    const most = own > OWN * this.memory ? 1 - OWN : 1 + OWN;
    const isTooMuch = own > LEFT * this.memory && two > (1 - LEFT) * this.memory;
    if (isTooMuch || all > most * this.memory) noMore();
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
   * What all of them take, what of that is somebody's, and what they and whoever else has most have, the `two`
   * together. With thousands of boards, nobody counts that anew for each stroke. So it takes a tenth of the
   * server's time at most, however many are open.
   */
  private count(by: string): { readonly all: number; readonly own: number; readonly two: number } {
    const now = performance.now();
    const boards = this.open.reduce((sum, { size }) => sum + size, 0);
    if (now >= this.until || boards !== this.boards) {
      [this.all, this.boards, this.until] = [0, boards, now + LASTS * boards];
      this.own.clear();
      for (const some of this.open) for (const { shares } of some.values()) this.add(shares);
      this.largest = [];
      for (const one of this.own) {
        const [first, second] = this.largest;
        if (first === undefined) this.largest = [one];
        else if (one[1] > first[1]) this.largest = [one, first];
        else if (second === undefined || one[1] > second[1]) this.largest = [first, one];
      }
    }
    const who = this.countsAs(by);
    const own = this.own.get(who) ?? 0;
    const [, other = 0] = this.largest.find(([one]) => one !== who) ?? [];
    return { all: this.all, own, two: own + other };
  }

  /** Under whose name it counts what somebody has. */
  private countsAs(userId: string): string {
    // ── quickdraw-game:start ──
    if (this.guests.has(userId)) return GUESTS;
    // ── quickdraw-game:end ──
    return userId;
  }

  private add(shares: Shares): void {
    for (const [by, bytes] of shares) {
      const who = this.countsAs(by);
      this.all += bytes;
      this.own.set(who, (this.own.get(who) ?? 0) + bytes);
    }
  }
}
