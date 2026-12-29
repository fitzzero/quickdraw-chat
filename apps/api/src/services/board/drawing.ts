/**
 * The drawing of one open board: quickdraw-ui's `Room`, and what a server has to know besides.
 *
 * - **The last strokes by their ids,** also those from before this server started. So one that comes again
 *   is drawn once.
 * - **The board as it's written down,** for its row and for whoever comes.
 * - **How large it is.** One board can only get so large (`size.ts`), and all that are open have a part of
 *   the memory together (`space.ts`). So before a stroke is done, it's asked for both.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type Answer,
  isNewer,
  Room,
  type Sent,
  type Start,
  type Stroke,
  type Who,
  wrongSent,
} from "@fitzzero/quickdraw-ui/board";
import { tooLong } from "@project/shared";
import { again } from "./again.js";
import { andThen, doneSaid, drawnIn, type Row } from "./database.js";
import { forgetMost, type Growth, growthOf, tooMuch } from "./size.js";
import type { Space } from "./space.js";
import { LEAST, type Shares, sharesOf } from "./weight.js";

/** A board as it was written down. */
interface Written {
  readonly start: Start;
  /** All of it but the drawing, as the row has that. */
  readonly beside: string;
}
const lettersIn = ({ start, beside }: Written): number => start.text.length + beside.length;

const NO_WORDS =
  "There's no room for more words on this board. Say first which threads are done, or go on with a new board.";

export class Drawing {
  /** Whether this version can read the board. If not, there's nothing of it here. */
  public readonly isKnown: boolean;
  /** What the threads at the board take in memory, in bytes. */
  public threads: () => number = () => 0;
  private current: Room;
  /** The last strokes, up to the newest one. */
  private drawn: ReturnType<typeof drawnIn>;
  private written: Written | undefined;
  /** No more letters than that would be in the board's row now. At first, nobody has counted them. */
  private letters = Infinity;
  /** Whose the memory was when somebody asked last, and what that depended on. */
  private counted: { readonly on: readonly unknown[]; readonly shares: Shares } | undefined;

  constructor(
    start: Start,
    private readonly space: Space,
  ) {
    this.isKnown = !isNewer(start);
    // It takes nothing of a board that it can't read, not even what it would know
    this.current = this.limited(new Room(this.isKnown ? start : undefined, Date.now));
    this.drawn = this.isKnown ? drawnIn(start) : [];
  }

  public get room(): Room {
    return this.current;
  }

  /** The drawings from before the last strokes take a quarter at most of what one board can have. */
  private limited(room: Room): Room {
    room.memory = Math.min(room.memory, this.space.forOne / 4);
    return room;
  }

  /** Writes the board down. That costs as much as the board, so it's done once for each stroke. */
  public down(): Written {
    const { n } = this.room;
    if (this.written?.start.n !== n) {
      const start = { ...this.room.start(), ...doneSaid(this.drawn, n) };
      const { n: _n, text: _text, ...others } = start;
      this.written = { start, beside: JSON.stringify(others) };
      this.letters = lettersIn(this.written);
    }
    return this.written;
  }

  /**
   * Draws a stroke, or says why not. One that was drawn before is only answered again. When there's no room
   * for it, that throws, and the page keeps its stroke.
   */
  public take(sent: Sent, who: Who): Omit<Answer, "n"> & { readonly stroke?: Stroke } {
    const { n } = this.room;
    const more = growthOf(this.room, sent);
    if (more.letters > 0 && !this.has(sent.id, sent.page)) {
      const why = this.tooMuch(sent, more);
      if (why !== undefined) return { wrong: [why] };
      // Every board has room for so much, whatever else is open
      if (this.weight + more.bytes > LEAST) this.space.refuseMore(who.id);
    }
    const { stroke, ...answer } = this.room.take(sent, who);
    const wrong = [...answer.wrong];
    if (stroke === undefined) {
      forgetMost(answer.wrong);
      return { ...answer, wrong };
    }
    if (stroke.n > n) {
      this.drawn = andThen(this.drawn, [stroke]);
      this.letters += more.letters;
    }
    return { stroke, ...answer, wrong };
  }

  /** Whether a stroke of this page is among the last ones. */
  private has(id: string, page: string): boolean {
    return this.drawn.some((one) => one.id === id && (one.page ?? page) === page);
  }

  /**
   * What is wrong with a stroke that takes back one which this board doesn't know. That can be as large as
   * any other, and not as large as one that brings something back.
   */
  public wrongBack({ undoes, ...sent }: Sent): string | undefined {
    if (undoes === undefined || this.has(undoes, sent.page)) return undefined;
    return wrongSent(sent) ?? tooLong(sent);
  }

  /** Why the board would get too large with a stroke that adds so much, if it would. */
  private tooMuch({ undoes, page, changes }: Sent, more: Growth): string | undefined {
    const isLess =
      changes.some((one) => one.do === "remove") ||
      (undoes !== undefined && this.has(undoes, page));
    const why = (): string | undefined =>
      tooMuch({ letters: this.letters, bytes: this.weight, most: this.space.forOne }, more, isLess);
    if (why() === undefined) return undefined;
    // The letters only go up as they're counted. So before anybody hears no, the row says how many there are
    this.down();
    return why();
  }

  /** Throws when there's no room for anything more that somebody says at this board. */
  public refuseWord(by: Who): void {
    if (this.weight > this.space.forOne) throw new QuickdrawError("CONFLICT", NO_WORDS);
    if (this.weight > LEAST) this.space.refuseMore(by.id);
  }

  /** What the board takes in memory, in bytes: its room, its threads, and the row as it was written down. */
  public get weight(): number {
    const written = this.written === undefined ? 0 : lettersIn(this.written);
    return this.room.weight + this.threads() + 2 * written;
  }

  /** Whose that is, when all but the strokes counts for this one. */
  public sharesFor(holder: string): Shares {
    const on = [holder, this.room, this.room.n, this.written, this.threads()];
    if (this.counted?.on.every((one, k) => one === on[k]) !== true) {
      this.counted = { on, shares: sharesOf(this.room.since(0), this.weight, holder) };
    }
    return this.counted.shares;
  }

  /**
   * Another server has written the board's row. That counts, and what only this one has is done again on it.
   * Answers what the row has, and the strokes that couldn't be done again.
   */
  public again(row: Row, start: Start): Pick<ReturnType<typeof again>, "row" | "lost"> {
    const { room, ...others } = again(this.room, row, start);
    this.current = this.limited(room);
    const mine = room.since(start.n).map(({ stroke }) => stroke);
    this.drawn = andThen(drawnIn(start), mine);
    this.written = undefined;
    return others;
  }
}
