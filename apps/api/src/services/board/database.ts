/** What everything that writes a board to the database has in common, and how much one row can have. */

import { writeText } from "@fitzzero/quickdraw-ui/bones";
import type { Kept, Room, Start } from "@fitzzero/quickdraw-ui/board";
import type { db } from "../../db.js";

export type Db = typeof db;

/**
 * The most letters that a drawing and what stands beside it have together.
 * quickdraw-ui says how big a drawing can get, so this is for the rest, such as
 * remarks. The whole starter in boxes has 25,000.
 */
export const MOST_LETTERS = 2_000_000;
/**
 * What the last strokes have moved has room for so many letters, also on a full board. Without
 * that, a page that is one stroke behind couldn't take anything away there after a restart.
 */
const FOR_MOVES = 500_000;

/** What a drawing has, and what stands beside it: its places and its remarks. */
export const lettersOf = ({ text, beside }: Pick<Start, "text" | "beside">): number =>
  text.length + JSON.stringify(beside).length;
export const lettersIn = (room: Room): number =>
  lettersOf({ text: writeText(room.tree), beside: room.beside() });

/** A board keeps its last 400 strokes, and what they have moved can have so many letters. */
export const MOST_MOVED = 10_000_000;
/** How many letters one stroke has moved: of each box, where it was and where it is. */
const letters = new WeakMap<Kept["moved"], number>();
function lettersMoved({ moved }: Kept): number {
  const known = letters.get(moved);
  if (known !== undefined) return known;
  const sum = [...moved].reduce((all, [from, to]) => all + from.length + to.length, 0);
  letters.set(moved, sum);
  return sum;
}
/** The same for all the strokes that a board keeps. */
export const movedIn = (room: Room): number =>
  room.since(0).reduce((sum, kept) => sum + lettersMoved(kept), 0);

/**
 * A board as its row has it, and as a page gets it. Besides the board itself, it says what the last
 * strokes have moved, for whoever has missed them. That's never more than there's room for:
 * the oldest goes first.
 */
export function fitting(start: Start, most = MOST_LETTERS, forMoves = FOR_MOVES): Start {
  const { moved = [], since = 0 } = start;
  let left = Math.max(forMoves, most - lettersOf(start));
  const newest = [...moved].reverse();
  const none = newest.findIndex((one) => {
    left -= JSON.stringify(one).length;
    return left < 0;
  });
  const gone = newest[none];
  if (gone === undefined) return start;
  return { ...start, moved: newest.slice(0, none).reverse(), since: Math.max(since, gone.n) };
}

/** Does one thing after the other, whatever has become of the one before. So nothing older comes last. */
export function newQueue(): <Answer>(work: () => Promise<Answer>) => Promise<Answer> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const mine = after(last, work);
    last = mine;
    return mine;
  };
}

async function after<Answer>(
  before: Promise<unknown>,
  work: () => Promise<Answer>,
): Promise<Answer> {
  await Promise.allSettled([before]);
  return work();
}
