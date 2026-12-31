/**
 * Whoever keeps the server busy waits. A stroke takes less than a millisecond, but hundreds of changes on a
 * big page can take a second, and so can a large board that has to be opened. The server does nothing else
 * meanwhile. So each person gets a tenth of its time at most. It goes by person, since anybody can enter
 * under a new page name, and an agent has a turn of its own.
 */

import { setTimeout as pause } from "node:timers/promises";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { TOO_MUCH_WAITS } from "@project/shared";
import type { AppPrincipal } from "../../quickdraw.js";

/** Somebody who calls, and what ends their call. */
export interface Caller {
  readonly principal: AppPrincipal;
  readonly signal?: AbortSignal | undefined;
  /** Their page has been at this board before, so it can have something that nobody else has. */
  readonly isBack?: boolean;
}
/** Comes after a wait, because a lot can have happened meanwhile. It throws when somebody may not go on any more. */
export type AskAgain = () => Promise<void>;

/** How many times longer somebody waits than they kept the server busy. */
const WAITS = 10;
/** So many letters of one person's strokes can wait at once: the largest one that there is, or many small ones. */
const MOST_LETTERS = 1_000_000;

const nameOf = ({ principal: { kind, userId } }: Caller): string => `${kind}:${userId}`;

export class Turns {
  /** Until when somebody waits. */
  private readonly until = new Map<string, number>();
  /** How many letters of somebody's strokes wait right now. */
  private readonly waiting = new Map<string, number>();

  /**
   * Does something once it's somebody's turn. To ask again takes a while, too, so the turn may be another
   * call's by then. `work` is never async: with a pause in it, all who wait would get through.
   */
  public async inTurn<Answer>(
    by: Caller,
    work: () => Answer,
    askAgain?: AskAgain,
  ): Promise<Answer> {
    const left = (): number => (this.until.get(nameOf(by)) ?? 0) - performance.now();
    for (let wait = left(); wait > 0; wait = left()) {
      await pause(wait, undefined, { signal: by.signal });
      await askAgain?.();
    }
    return this.busy(by, work);
  }

  /** Does something at once that keeps the server busy. Then it takes a while until it's their turn again. */
  public busy<Answer>(by: Caller, work: () => Answer): Answer {
    const from = performance.now();
    try {
      return work();
    } finally {
      const now = performance.now();
      this.until.set(nameOf(by), now + WAITS * (now - from));
    }
  }

  /**
   * Keeps a stroke with so many letters for as long as it waits. When too much of somebody's waits already,
   * that throws, and their page keeps the stroke.
   */
  public async keep<Answer>(
    by: Caller,
    letters: number,
    work: () => Promise<Answer>,
  ): Promise<Answer> {
    const [who, { waiting }] = [nameOf(by), this];
    const before = waiting.get(who) ?? 0;
    if (before > 0 && before + letters > MOST_LETTERS) {
      throw new QuickdrawError(
        "CONFLICT",
        "Too much of yours waits already. Send it again in a moment",
        TOO_MUCH_WAITS,
      );
    }
    waiting.set(who, before + letters);
    try {
      return await work();
    } finally {
      const after = (waiting.get(who) ?? 0) - letters;
      if (after > 0) waiting.set(who, after);
      else waiting.delete(who);
    }
  }

  /** Forgets who doesn't wait any more. */
  public sweep(): void {
    const now = performance.now();
    for (const [who, until] of this.until) if (until < now) this.until.delete(who);
  }
}
