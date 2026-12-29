/**
 * Whoever waits at a board for the others: the agents. One of them draws along like
 * somebody who listens, so it's its turn once the others have drawn something and
 * rest. Nobody wants an answer to half a thought. But whoever says something has
 * finished it with Enter, so then it's its turn at once.
 *
 * Nothing here looks again and again. Whoever waits hears of each stroke and each
 * hand, and has a timer for the end of the rest and one for the end of the wait.
 */

import type { Hand } from "@fitzzero/quickdraw-ui/board";

/** How long waiting takes, in milliseconds. */
export interface Patience {
  /** People rest once they have done nothing for so long. */
  readonly quiet: number;
  /** A hand that is down but hasn't moved for so long rests as well: somebody left with a field open. */
  readonly still: number;
  /** Whoever waits does so at most, in one call. */
  readonly wait: number;
}

/**
 * Why somebody doesn't wait any more: it's their turn, or their time is over. Or
 * they have gone, had to go, made room for somebody else, wait in another call by
 * now, a newer server has the board, or this one stops.
 */
export type End = "turn" | "late" | "gone" | "sent away" | "no room" | "again" | "newer" | "stops";

/** What somebody waits for. */
export interface News {
  /** Whether somebody has told them something, */
  readonly isTold: () => boolean;
  /** and whether something has happened on the board. */
  readonly isDrawn: () => boolean;
}

interface Listener {
  /** Something has happened, so maybe it's their turn. */
  readonly look: () => void;
  readonly end: (why: End) => void;
}

/** Whether a hand draws, carries or types. */
const isDown = ({ does }: Hand): boolean =>
  does === "draws" || does === "carries" || does === "types";

export class Listeners {
  private readonly all = new Map<string, Listener>();
  /** The people's hands that are down, by page: what each does, and since when it does just that. */
  private readonly down = new Map<string, { readonly does: string; readonly since: number }>();
  /** When somebody drew or let go last. */
  private last = 0;

  constructor(private readonly times: Patience) {}

  /** What the hand of a person does. */
  public moves(page: string, hand: Hand): void {
    const before = this.down.get(page);
    if (!isDown(hand)) {
      if (before !== undefined) this.rests(page);
      return;
    }
    const does = JSON.stringify(hand);
    // A page says the same again and again, to keep what it holds
    if (before?.does === does) return;
    this.down.set(page, { does, since: Date.now() });
    this.look();
  }

  /** A person has drawn, or lets go of what they had in hand. From now on they rest. */
  public rests(page: string): void {
    this.down.delete(page);
    this.last = Date.now();
    this.look();
  }

  /** The pages of the people who are at it right now. */
  public busy(): string[] {
    const since = Date.now() - this.times.still;
    return [...this.down].flatMap(([page, hand]) => (hand.since > since ? [page] : []));
  }

  /** Something has happened that somebody may wait for. */
  public look(): void {
    for (const { look } of [...this.all.values()]) look();
  }

  /** Waits until it's somebody's turn, and answers why the wait is over. */
  public wait(name: string, { isTold, isDrawn }: News, signal: AbortSignal): Promise<End> {
    this.end(name, "again");
    return new Promise((resolve) => {
      let rest: ReturnType<typeof setTimeout> | undefined;
      const end = (why: End): void => {
        clearTimeout(rest);
        clearTimeout(late);
        signal.removeEventListener("abort", goes);
        this.all.delete(name);
        resolve(why);
      };
      const look = (): void => {
        clearTimeout(rest);
        const left = isTold() ? 0 : this.restAt() - Date.now();
        if (left > 0 && isDrawn()) rest = setTimeout(look, left);
        else if (isTold() || isDrawn()) end("turn");
      };
      const goes = (): void => {
        end("gone");
      };
      const late = setTimeout(end, this.times.wait, "late");
      signal.addEventListener("abort", goes);
      this.all.set(name, { look, end });
      if (signal.aborted) goes();
      else look();
    });
  }

  /** Whether somebody waits right now. */
  public has(name: string): boolean {
    return this.all.has(name);
  }

  /** Ends somebody's wait, if they wait. */
  public end(name: string, why: End): void {
    this.all.get(name)?.end(why);
  }

  /** When everybody will have rested, if nobody does anything until then. */
  private restAt(): number {
    const hands = [...this.down.values()].map(({ since }) => since + this.times.still);
    return Math.max(this.last + this.times.quiet, ...hands);
  }
}
