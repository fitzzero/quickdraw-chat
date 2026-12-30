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
  type Answered,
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
import { andThen, doneSaid, type Drawn, drawnIn, KNOWN, type Row } from "./database.js";
import { forgetMost, type Growth, growthOf, onlyTakesAway, tookMuch, tooMuch } from "./size.js";
import type { Space } from "./space.js";
import {
  LEAST,
  type Own,
  ownOf,
  type Shares,
  sharesOf,
  weightOfNo,
  weightOfRoom,
} from "./weight.js";

/** A board as it was written down. */
interface Written {
  readonly start: Start;
  /** All of it but the drawing, as the row has that. */
  readonly beside: string;
}
const lettersIn = ({ start, beside }: Written): number => start.text.length + beside.length;
const isSame = (some: readonly unknown[], others: readonly unknown[]): boolean =>
  some.every((one, k) => one === others[k]);

/** A board remembers so many strokes that somebody may want to take back later, and so many that a page takes back now. */
const MOST_WANTED = 100;
const NOBODY: Who = { id: "", name: "" };

const NO_WORDS =
  "There's no room for more words on this board. Say first which threads are done, or go on with a new board.";

export class Drawing {
  /** Whether this version can read the board. If not, there's nothing of it here. */
  public readonly isKnown: boolean;
  /** What the threads at the board take in memory, in bytes. */
  public threads: () => number = () => 0;
  private current: Room;
  /** The last strokes, up to the newest one. */
  private drawn: readonly Drawn[];
  /**
   * The strokes that somebody wants to take back, the last one of each page. That can have to wait for room, and
   * the others can draw hundreds meanwhile. Then the board still knows these.
   */
  private wanted: readonly Drawn[] = [];
  /**
   * The last strokes that have taken away a lot. Somebody can want that back much later, as after a while without
   * a connection. Or a page has several, and the first one waits for room, so nobody has heard of the next yet.
   */
  private large: readonly Drawn[] = [];
  /** What the room keeps of the last strokes that it has refused, and who has sent them. */
  private refused: readonly Own[] = [];
  private written: Written | undefined;
  /** No more letters than that would be in the board's row now. At first, nobody has counted them. */
  private letters = Infinity;
  /** What the board took when somebody asked last, and what that depended on. */
  private weighed: { readonly on: readonly unknown[]; readonly bytes: number } | undefined;
  /** The same for whose that was. */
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
    const before = this.answerTo(sent);
    if (before.stroke !== undefined) return before;
    const { n } = this.room;
    const more = growthOf(this.room, sent);
    const onlyLess = onlyTakesAway(sent);
    const why = onlyLess ? undefined : this.tooMuch(sent, more);
    if (why !== undefined) return { wrong: [why] };
    // Every board has room for so much, whatever else is open
    if (this.weight + more.bytes > LEAST) this.refuse(who.id, onlyLess);
    const answer = this.room.take(sent, who);
    const wrong = [...answer.wrong];
    if (answer.stroke === undefined) {
      forgetMost(answer.wrong);
      // Of some, the room keeps nothing. And the same one again gets the answer that it has kept
      if (answer !== before && answer === this.answerTo(sent)) {
        const bytes = weightOfNo([sent.page, sent.id, ...answer.wrong].join("").length);
        this.refused = [...this.refused, { by: who.id, bytes }].slice(-KNOWN);
      }
    } else if (answer.stroke.n > n) {
      this.remember(answer.stroke);
      this.letters += more.letters;
    }
    return { ...answer, wrong };
  }

  /**
   * What the room answers to a stroke with this name, without doing anything: the stroke itself if it was drawn
   * before, or the same no as then. quickdraw-ui, to go with a later version: one can only ask with a stroke.
   * This one comes from after the newest one, so nothing else becomes of it.
   */
  private answerTo({ id, page }: Sent): Answered {
    return this.room.take({ id, page, at: this.room.n + 1, changes: [] }, NOBODY);
  }

  /** The board knows a stroke that was just drawn, and for longer when only its undo can bring back what it took. */
  private remember(stroke: Stroke): void {
    const { id, page, n } = stroke;
    this.drawn = andThen(this.drawn, [stroke]);
    if (this.room.since(n - 1).some(tookMuch)) {
      this.large = [...this.large, { id, page }].slice(-MOST_WANTED);
    }
  }

  /** Whether the board still knows a stroke that somebody takes back. */
  private knows(id: string, page: string): boolean {
    const isIt = (one: Drawn): boolean => one.id === id && (one.page ?? page) === page;
    return [this.drawn, this.wanted, this.large].some((all) => all.some(isIt));
  }

  /**
   * What is wrong with a stroke that takes back one which this board doesn't know. That can be as large as
   * any other, and not as large as one that brings something back. From now on, the board knows the one that
   * is taken back, however long that has to wait.
   */
  public wrongBack({ undoes, ...sent }: Sent): string | undefined {
    const { page } = sent;
    // One that was drawn before is only answered again
    if (undoes === undefined || this.answerTo(sent).stroke !== undefined) return undefined;
    if (!this.knows(undoes, page)) return wrongSent(sent) ?? tooLong(sent);
    const others = this.wanted.filter((one) => one.page !== page);
    this.wanted = [...others, { id: undoes, page }].slice(-MOST_WANTED);
    return undefined;
  }

  /** Why the board would get too large with a stroke that adds so much, if it would. */
  private tooMuch({ undoes, page, changes }: Sent, more: Growth): string | undefined {
    const isLess =
      changes.some((one) => one.do === "remove") ||
      (undoes !== undefined && this.knows(undoes, page));
    const why = (): string | undefined => {
      const { letters, weight: bytes } = this;
      const size = { letters, bytes, there: () => this.there, most: this.space.forOne };
      return tooMuch(size, more, isLess);
    };
    if (why() === undefined) return undefined;
    // The letters only go up as they're counted. So before anybody hears no, the row says how many there are
    this.down();
    return why();
  }

  /** Throws when there's no room for a stroke of somebody's. `onlyLess` is one that only takes something away. */
  private refuse(by: string, onlyLess: boolean): void {
    if (!onlyLess) {
      this.space.refuseMore(by);
      return;
    }
    this.space.refuseLess(by, this.there);
  }

  /** Throws when there's no room for anything more that somebody says at this board. */
  public refuseWord(by: Who): void {
    if (this.there > this.space.forOne) throw new QuickdrawError("CONFLICT", NO_WORDS);
    if (this.weight > LEAST) this.space.refuseMore(by.id);
  }

  /**
   * What the board takes in memory, in bytes: its room with what that has refused, its threads, and the row as
   * it was written down.
   */
  public get weight(): number {
    return this.weigh().bytes;
  }

  /** One stroke asks several times how much the board takes. That's only counted anew when something has changed. */
  private weigh(): { readonly on: readonly unknown[]; readonly bytes: number } {
    const { room, written, refused } = this;
    const on = [room, room.n, written, refused, this.threads()];
    if (this.weighed === undefined || !isSame(on, this.weighed.on)) {
      const down = written === undefined ? 0 : 2 * lettersIn(written);
      const noes = refused.reduce((sum, { bytes }) => sum + bytes, 0);
      this.weighed = { on, bytes: weightOfRoom(room) + noes + this.threads() + down };
    }
    return this.weighed;
  }

  /** What of that the last strokes take, and those that were refused. */
  private get kept(): readonly Own[] {
    return [...this.room.since(0).map(ownOf), ...this.refused];
  }

  /** The rest is what stands on the board. */
  private get there(): number {
    return this.kept.reduce((rest, { bytes }) => rest - bytes, this.weight);
  }

  /** Whose all of it is, when all but these counts for this one. */
  public sharesFor(holder: string): Shares {
    const weighed = this.weigh();
    const on = [holder, weighed];
    if (this.counted === undefined || !isSame(on, this.counted.on)) {
      this.counted = { on, shares: sharesOf(this.kept, weighed.bytes, holder) };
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
    // The new room has refused nothing yet. What pages want to take back, they still do
    this.refused = [];
    return others;
  }
}
