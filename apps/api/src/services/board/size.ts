/**
 * How large one board can get on this server. quickdraw-ui says how many boxes and letters a drawing
 * has at most. Two more things count here, because the server pays for them: how long the board's row
 * is, which is written down each time that it's stored, and what the open board takes in memory.
 *
 * Both are asked before a stroke is done, because the others hear of it at once. So this says what a
 * stroke adds at most, and mostly it adds less.
 */

import type { Box, Change, Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Room, Sent } from "@fitzzero/quickdraw-ui/board";
import { isIn, landsAt, whereIs } from "./pins.js";

/** What a stroke adds at most. */
export interface Growth {
  /** To the board's row, */
  readonly letters: number;
  /** and to what the board takes in memory. */
  readonly bytes: number;
}

/** What a board has right now. */
export interface Size {
  /** Its row has no more letters than that. */
  readonly letters: number;
  /** So much it takes in memory, */
  readonly bytes: number;
  /** and so much it may take there. */
  readonly most: number;
}

/** What one board takes in memory at most. The largest drawing there can be takes about 45 MB of that. */
export const MOST_BYTES = 50_000_000;
/**
 * So many letters its row has at most, for a stroke that only adds something, and for one that also takes
 * something away or back. In all, a row never has more than 5,000,000: with a new name for a page, every
 * address on the board can get longer, and nobody knows before how much that is.
 */
const [MOST_LETTERS, MOST_WITH_LESS] = [2_500_000, 3_000_000];
/** In memory, a stroke that takes something away or back may use so many times as much. */
const WITH_LESS = 1.25;
/**
 * And one that only adds something needs so many times the room that it takes. So on a board that gets
 * full, the large strokes stop first. The small ones go on, and each takes the place of an old one.
 */
const SPARE = 4;

const TOO_LONG =
  "This board is as large as it can get. Take something away first, or go on with a new one.";
const TOO_HEAVY =
  "That's too much for this board right now. Do it in smaller parts, or go on with a new board.";
const REFUSED = "This was refused before.";

/** So many boxes a page has at most. */
const MOST_BOXES = 2_000;
/** In a row, each box has a line, and so many spaces stand there for each box around it. */
const SPACES = 2;
/** What a box says about itself is at most so many times as long there as in a stroke: "only in a, only in b". */
const WRITTEN = 2.5;
/** The server writes a name with each remark. */
const A_NAME = 150;
/** What each of these takes in memory, together with what its stroke keeps. */
const [A_BOX, A_CHANGE, A_REMARK, A_PLACE, A_LETTER] = [450, 900, 600, 300, 2.4];

/** How many boxes an address leads through. The top level is none. */
const levelsIn = (address: string): number => (address === "" ? 0 : address.split(".").length);

/** How many boxes these are with all that is in them, and how many stand around each, all added up. */
function countIn(all: readonly Box[], level: number): { boxes: number; around: number } {
  let [boxes, around] = [all.length, all.length * level];
  for (const { inside = [] } of all) {
    const more = countIn(inside, level + 1);
    [boxes, around] = [boxes + more.boxes, around + more.around];
  }
  return { boxes, around };
}

function boxAt({ boxes }: Tree, address: string): Box | undefined {
  let found: Box | undefined;
  let all = boxes;
  for (const name of address.split(".")) {
    found = all.find((box) => box.name === name);
    all = found?.inside ?? [];
  }
  return found;
}

/** What says where the boxes of a board are. */
type Drawing = Pick<Room, "tree" | "follow" | "places">;

/**
 * How many boxes go along when this one moves. `landed` is where the same stroke has put others before. One
 * of them can be in it by now, or have its name. Then nobody knows, so it counts like a whole page.
 */
function boxesWith(room: Drawing, box: string, at: number, landed: readonly string[]): number {
  if (landed.some((one) => isIn(one, box) || isIn(box, one))) return MOST_BOXES;
  const here = whereIs(room.follow(box, at));
  const found = here === undefined ? undefined : boxAt(room.tree, here);
  return found === undefined ? MOST_BOXES : countIn([found], 0).boxes;
}

/** Whether something is there after a change that wasn't there before it. */
const adds = (one: Change): boolean => {
  if (one.do === "remove" || one.do === "disconnect") return false;
  return one.do !== "set" || Object.keys(one.facts).length > 0;
};

/** The same beside the drawing. A page that only lies somewhere else adds nothing. */
function addsBeside({ places }: Drawing, beside: Sent["beside"]) {
  const lengthOf = (value: unknown): number => JSON.stringify(value).length;
  return {
    remarks: (beside?.notes ?? []).filter(({ says }) => says !== null),
    pages: Object.entries(beside?.places ?? {}).filter(([page, place]) => {
      const before = places.get(page);
      return place !== null && (before === undefined || lengthOf(place) > lengthOf(before));
    }),
  };
}

/** What a stroke adds to a board at most. That's nothing when it only takes something away. */
export function growthOf(room: Drawing, { at, changes, beside }: Sent): Growth {
  const all = changes.filter(adds);
  const { remarks, pages } = addsBeside(room, beside);
  if (all.length + remarks.length + pages.length === 0) return { letters: 0, bytes: 0 };
  let [boxes, around] = [0, 0];
  const landed: string[] = [];
  for (const one of all) {
    if (one.do === "add") {
      const more = countIn([one.box], levelsIn(one.into ?? ""));
      [boxes, around] = [boxes + more.boxes, around + more.around];
    } else if (one.do === "move" && one.into !== undefined) {
      const deeper = levelsIn(one.into) + 1 - levelsIn(one.box);
      if (deeper > 0) around += deeper * boxesWith(room, one.box, at, landed);
    }
    const there = landsAt(one);
    if (there !== undefined) landed.push(there);
  }
  const said = JSON.stringify([all, remarks, pages]).length;
  const besides = A_REMARK * remarks.length + A_PLACE * pages.length;
  return {
    letters: WRITTEN * said + SPACES * around + A_NAME * remarks.length,
    bytes: A_LETTER * said + A_BOX * boxes + A_CHANGE * all.length + besides,
  };
}

/** Why a board can't take a stroke that adds so much, if it can't. `isLess` is one that also takes something away or back. */
export function tooMuch(size: Size, more: Growth, isLess: boolean): string | undefined {
  // What only makes a board smaller always works
  if (more.letters === 0) return undefined;
  if (size.letters + more.letters > (isLess ? MOST_WITH_LESS : MOST_LETTERS)) return TOO_LONG;
  const isTooHeavy = isLess
    ? size.bytes + more.bytes > WITH_LESS * size.most
    : size.bytes + SPARE * more.bytes > size.most;
  return isTooHeavy ? TOO_HEAVY : undefined;
}

/** So many letters a room keeps of why it has refused a stroke. */
const MOST_KEPT = 1_000;
/**
 * quickdraw-ui, to go with a later version: a room keeps every sentence about each of the last 400
 * strokes that it has refused, and its weight doesn't say so. This leaves it only the first ones. They're
 * the answer when the same stroke comes again.
 */
export function forgetMost(wrong: readonly string[]): void {
  let left = MOST_KEPT;
  // As copies, or each would keep the long text that it was cut out of
  const first = structuredClone(wrong.filter((one) => (left -= one.length) >= 0));
  if (first.length === 0 && wrong.length > 0) first.push(REFUSED);
  for (const [k, one] of first.entries()) Reflect.set(wrong, k, one);
  Reflect.set(wrong, "length", first.length);
}
