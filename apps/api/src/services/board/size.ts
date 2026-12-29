/**
 * What a board takes: how many letters in its row, and how many bytes in the server's memory.
 * Nobody can ask V8 what one board has there, so this counts what is known to be large. The
 * numbers were measured with Node 26, and are rather too high than too low:
 *
 * - The starter's own pages, 25,000 letters in 100 boxes, take less than a megabyte. A drawing
 *   that is as large as quickdraw-ui lets it get takes 6.
 * - The last 400 strokes take more than the drawing, since each keeps the page that it has
 *   changed as it was before: 25 KB for a page with 100 boxes, and 400 KB for one with 2,000.
 *   A new name for a page with deep addresses takes several megabytes.
 */

import { entries, type Tree, writeText } from "@fitzzero/quickdraw-ui/bones";
import type { Room, Start } from "@fitzzero/quickdraw-ui/board";

/**
 * The most letters in a board's row. quickdraw-ui says how big a drawing can
 * get, so this is for the rest, such as remarks. The whole starter in boxes has
 * 25,000.
 */
export const MOST_LETTERS = 2_000_000;

/**
 * What the last strokes have moved has room for so many letters, also on a full board. Without
 * that, a page that is one stroke behind couldn't take anything away there.
 */
const FOR_MOVES = 500_000;

/** What a drawing has, and what stands beside it: its places and its remarks. */
export const lettersOf = ({ text, beside }: Pick<Start, "text" | "beside">): number =>
  text.length + JSON.stringify(beside).length;
export const lettersIn = (room: Room): number =>
  lettersOf({ text: writeText(room.tree), beside: room.beside() });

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

/** How many bytes a board takes without its strokes. */
export function weightOf({ tree }: Room, letters: number): number {
  return 200_000 + 2 * letters + 300 * entries(tree).length;
}

/** How many bytes the last strokes take, one by one: only those after stroke `n`. */
export function weightsSince(room: Room, n: number): number[] {
  const kept = room.since(n);
  return kept.map(({ stroke, before, moved }, k) => {
    const after: Tree = kept[k + 1]?.before ?? room.tree;
    const still = new Set(after.boxes);
    // Only this stroke still knows them
    const old = entries({ boxes: before.boxes.filter((box) => !still.has(box)), arrows: [] });
    const addresses = old.reduce((sum, { path }) => sum + path.length, 0);
    const moves = [...moved].reduce((sum, [from, to]) => sum + 100 + from.length + to.length, 0);
    const itself = 10_000 + 2 * JSON.stringify(stroke).length + 50 * before.boxes.length;
    return itself + 220 * old.length + addresses / 5 + moves;
  });
}
