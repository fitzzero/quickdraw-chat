/**
 * How large one board can get on this server. quickdraw-ui says how many boxes and letters a drawing
 * has at most. Two more things count here, because the server pays for them: how long the board's row
 * is, which is written down each time that it's stored, and what the open board takes in memory.
 *
 * Both are asked before a stroke is done, because the others hear of it at once. So this says what a
 * stroke adds at most, and mostly it adds less.
 */

import type { Box, Change, Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Kept, Room, Sent } from "@fitzzero/quickdraw-ui/board";
import { isIn, landsAt, whereIs } from "./pins.js";
import { A_PLACE, AN_ANSWER, extentOf, lettersOf, longer } from "./weight.js";

/** What a stroke adds at most. */
export interface Growth {
  /** To the board's row: nothing, when it only takes something away or puts a page somewhere else. */
  readonly letters: number;
  /** To what the board takes in memory. The board keeps each stroke for a while, so that's always something. */
  readonly bytes: number;
}

/** What a board has right now. */
export interface Size {
  /** Its row has no more letters than that. */
  readonly letters: number;
  /** So much it takes in memory, */
  readonly bytes: number;
  /** so much of that is what stands on it, without the strokes that it keeps for a while, */
  readonly there: () => number;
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
 * full, the large strokes stop first.
 */
const SPARE = 4;
/**
 * One that adds so little is small: a few boxes, or pages that go somewhere else. It takes the place of an old one.
 * So it only needs room beside what stands on the board, also when that keeps a lot of what others have taken away
 * and back. After 400 of them all of that is gone, and they take a few megabytes.
 */
const SMALL = 10_000;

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
/** What each of these takes in memory, together with what its stroke keeps, */
const [A_STROKE, A_BOX, A_CHANGE, A_REMARK, A_PAGE] = [1_500, 450, 900, 600, 300];
/** and a letter: in a new box, and anywhere else. A stroke keeps each address up to five times. */
const [A_LETTER, AND_ELSEWHERE] = [4, 10];

/** How many boxes an address leads through. The top level is none. */
const levelsIn = (address: string): number => (address === "" ? 0 : address.split(".").length);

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
  return found === undefined ? MOST_BOXES : extentOf(found).boxes;
}

/** Whether something is there after a change that wasn't there before it. */
const adds = (one: Change): boolean => {
  if (one.do === "remove" || one.do === "disconnect") return false;
  return one.do !== "set" || Object.keys(one.facts).length > 0;
};

/** Whether a stroke only takes something away. */
export function onlyTakesAway({
  changes,
  beside: { places = {}, notes = [] } = {},
}: Sent): boolean {
  const isLeft = Object.values(places).some((place) => place !== null);
  return !isLeft && !changes.some(adds) && notes.every(({ says }) => says === null);
}

const lengthOf = (value: unknown): number => JSON.stringify(value).length;

/** Half of the changes and of the letters that a stroke can have, unless it takes another one back. */
const [MANY_CHANGES, MANY_LETTERS] = [250, 50_000];
/**
 * Whether a stroke has taken away so much that perhaps no other one can bring it back but its undo. That one says
 * a little more than what has gone. So half of the limits is enough.
 */
export function tookMuch({ did, besideBack = {} }: Kept): boolean {
  const back = did.flatMap((one) => one.back);
  return back.length > MANY_CHANGES || lengthOf([back, besideBack]) > MANY_LETTERS;
}

/** How much the boxes add in a stroke. */
interface Boxes {
  /** How many new ones there are. */
  readonly many: number;
  /** How many more stand around all of them, */
  readonly around: number;
  /** and what their addresses take, as far as they get long. */
  readonly far: number;
}
function boxesIn(room: Drawing, { at, changes }: Sent): Boxes {
  let [many, around, far] = [0, 0, 0];
  const landed: string[] = [];
  for (const one of changes) {
    const there = landsAt(one);
    if (there === undefined) continue;
    if (one.do === "add") {
      const { boxes, levels, letters } = extentOf(one.box);
      many += boxes;
      around += levels + boxes * levelsIn(one.into ?? "");
      far += longer(letters + boxes * (there.length - one.box.name.length), boxes);
    } else if ("box" in one) {
      const deeper = Math.max(0, levelsIn(there) - levelsIn(one.box));
      const more = Math.max(0, there.length - one.box.length);
      const along = deeper + more > 0 ? boxesWith(room, one.box, at, landed) : 0;
      around += deeper * along;
      far += longer(more * along, 0);
    }
    landed.push(there);
  }
  return { many, around, far };
}

/** How many answers come with a change, beside the first one of each choice: with new boxes, or for one that is there. */
function answersIn(one: Change): number {
  if (one.do === "add") return extentOf(one.box).answers;
  return one.do === "set" ? (one.facts.moreWords?.length ?? 0) : 0;
}

/** What a stroke adds to a board at most. */
export function growthOf(room: Drawing, sent: Sent): Growth {
  const { changes, beside = {} } = sent;
  const { places = {}, notes = [] } = beside;
  const all = changes.filter(adds);
  const remarks = notes.filter(({ says }) => says !== null);
  const pages = Object.entries(places);
  // One that only lies somewhere else is no longer in the row
  const wider = pages.filter(([page, place]) => {
    const before = room.places.get(page);
    return place !== null && (before === undefined || lengthOf(place) > lengthOf(before));
  });
  const { many, around, far } = boxesIn(room, sent);
  const answers = changes.reduce((sum, one) => sum + answersIn(one), 0);
  const [length, elsewhere] = [lengthOf([changes, beside]), lettersOf([changes, beside])];
  const isLonger = all.length + remarks.length + wider.length > 0;
  const written = isLonger ? WRITTEN * lengthOf([all, remarks, wider]) : 0;
  const besides = A_REMARK * notes.length + A_PLACE * pages.length + A_PAGE * wider.length;
  return {
    letters: written + SPACES * around + A_NAME * remarks.length,
    bytes:
      A_STROKE +
      A_LETTER * (length - elsewhere) +
      AND_ELSEWHERE * elsewhere +
      A_BOX * many +
      AN_ANSWER * answers +
      A_CHANGE * changes.length +
      besides +
      far,
  };
}

/** Why a board can't take a stroke that adds so much, if it can't. `isLess` is one that also takes something away or back. */
export function tooMuch(size: Size, more: Growth, isLess: boolean): string | undefined {
  const most = isLess ? MOST_WITH_LESS : MOST_LETTERS;
  if (more.letters > 0 && size.letters + more.letters > most) return TOO_LONG;
  const fits = isLess
    ? size.bytes + more.bytes <= WITH_LESS * size.most
    : size.bytes + SPARE * more.bytes <= size.most;
  if (fits) return undefined;
  return more.bytes <= SMALL && size.there() + more.bytes <= size.most ? undefined : TOO_HEAVY;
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
