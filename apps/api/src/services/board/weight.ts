/**
 * What a board takes in memory, in bytes and roughly, and whose that is. quickdraw-ui's `Room` says it for
 * the drawing and its last strokes, and `matters.ts` for the threads. This adds what the room leaves out, and
 * says it for a board that isn't open yet.
 */

import type { Kept, Room, Stroke } from "@fitzzero/quickdraw-ui/board";
import type { Box } from "@fitzzero/quickdraw-ui/bones";
import type { Db } from "./database.js";
import { RECENT, weightOf } from "./matters.js";

/**
 * Every open board counts for so much at least. So whoever is at a small one can always draw there. With 400
 * boxes and somebody at it, one takes a little less than that.
 */
export const LEAST = 250_000;

/** What each of these takes that is in a board's row: a line of the drawing, a letter of it, and one beside it. */
const [A_LINE, A_LETTER, BESIDE] = [450, 2.4, 12];

/**
 * What a board will take once it's open, or undefined when it's gone. Only the database counts for that, and
 * nothing of the board is read. So whoever has to wait for room costs next to nothing.
 */
export async function weightOfRow(db: Db, id: string): Promise<number | undefined> {
  const [row] = await db.$queryRaw<
    {
      lines: number;
      drawing: number;
      beside: number;
      threads: number;
      pins: number;
      words: number;
      letters: number;
    }[]
  >`
    SELECT length(b."drawing") - length(replace(b."drawing", E'\n', '')) AS "lines",
      length(b."drawing") AS "drawing", length(b."beside") AS "beside",
      t."threads"::int AS "threads", t."pins"::int AS "pins",
      t."words"::int AS "words", t."letters"::int AS "letters"
    FROM "boards" b
    CROSS JOIN LATERAL (
      SELECT count(*) AS "threads", coalesce(sum(p."pins"), 0) AS "pins",
        coalesce(sum(w."words"), 0) AS "words",
        coalesce(sum(length(t."title") + w."letters"), 0) AS "letters"
      FROM "board_threads" t
      CROSS JOIN LATERAL (
        SELECT count(*) AS "pins" FROM "board_pins" WHERE "thread_id" = t."id"
      ) p
      CROSS JOIN LATERAL (
        SELECT count(*) AS "words", coalesce(sum(length("says")), 0) AS "letters"
        FROM (
          SELECT "says" FROM "board_words" WHERE "thread_id" = t."id"
          ORDER BY "created_at" DESC LIMIT ${RECENT}
        ) r
      ) w
      WHERE t."board_id" = b."id"
    ) t
    WHERE b."id" = ${id}`;
  if (row === undefined) return undefined;
  const { lines, drawing, beside, ...threads } = row;
  return A_LINE * lines + A_LETTER * drawing + BESIDE * beside + weightOf(threads);
}

// --- quickdraw-ui, to go with a later version: `Room.weight` leaves out how long an address is, most of what a
// box says about itself, and where a stroke has put pages. That's little on most boards. But a room keeps the
// whole address of each box, and all that a stroke has said or taken away. And its numbers are those of Node 26.
// The server has Node 24, and there a stroke takes more. `weight.test.ts` has to run with that one, as in CI.

/** So much a letter takes when they aren't all Latin ones. */
const IN_MEMORY = 2;
/** So much of that the room itself says for each letter that one reads. */
const A_ROOM_SAYS = 1.2;
/** What the room says for a box, or for each part of a stroke, has room for so many bytes of that. */
const SHORT = 180;
/** So much a stroke keeps of a page that it has put somewhere: where it is, and where it was. */
export const A_PLACE = 245;
/** For each box that a box stands beside, it takes so many bytes more than the letters of that, */
const A_SIDE = 40;
/** and for each answer of a choice but its first one. A short text takes more than its letters, and there can be 200. */
export const AN_ANSWER = 24;

/** What so many letters take beyond that, in so many boxes or parts of a stroke. */
export const longer = (letters: number, parts: number): number =>
  Math.max(0, IN_MEMORY * letters - SHORT * parts);

const said = new WeakMap<Box, number>();
/** What a box says about itself, such as what it stands beside, takes so many bytes more than the room says. */
function factsOf(box: Box): number {
  const before = said.get(box);
  if (before !== undefined) return before;
  const { name: _name, inside: _inside, ...facts } = box;
  const { words = "", moreWords = [], near = [] } = facts;
  // without the brackets around all of it
  const letters = JSON.stringify(facts).length - 2;
  const text = Math.max(0, Math.round(IN_MEMORY * letters - A_ROOM_SAYS * words.length));
  const bytes = text + A_SIDE * near.length + AN_ANSWER * moreWords.length;
  said.set(box, bytes);
  return bytes;
}

/** A box with all that is in it. */
interface Extent {
  readonly boxes: number;
  /** How far each of them is in this one, all added up, */
  readonly levels: number;
  /** how many letters their addresses have from this one on, */
  readonly letters: number;
  /** how many answers their choices have beside the first one, */
  readonly answers: number;
  /** and what all that they say about themselves takes, in bytes. */
  readonly facts: number;
}
const known = new WeakMap<Box, Extent>();
/** No box ever changes: after a change, it's another one. So each is only looked at once. */
export function extentOf(box: Box): Extent {
  const { name, inside = [], moreWords = [] } = box;
  if (inside.length === 0) {
    const own = { answers: moreWords.length, facts: factsOf(box) };
    return { boxes: 1, levels: 0, letters: name.length, ...own };
  }
  const before = known.get(box);
  if (before !== undefined) return before;
  let [boxes, levels, letters, answers, facts] = [1, 0, 0, moreWords.length, factsOf(box)];
  for (const one of inside) {
    const its = extentOf(one);
    boxes += its.boxes;
    levels += its.levels + its.boxes;
    // with the dot before each
    letters += its.letters + its.boxes;
    answers += its.answers;
    facts += its.facts;
  }
  const all = { boxes, levels, letters: letters + boxes * name.length, answers, facts };
  known.set(box, all);
  return all;
}

/** How many letters something has, but for boxes. Those count by themselves. */
export const lettersOf = (value: unknown): number =>
  JSON.stringify(value, (key, one: unknown) =>
    key === "box" && typeof one === "object" ? undefined : one,
  ).length;

const besides = new WeakMap<Stroke, number>();
/** What a stroke keeps besides what the room says. */
function besidesIn({ stroke, did, moved }: Kept): number {
  const before = besides.get(stroke);
  if (before !== undefined) return before;
  const { changes, beside: { places = {}, notes = [] } = {} } = stroke;
  // The boxes that it has brought are on the board, and count there
  const length = lettersOf(stroke);
  // What it did, what takes that back, and where boxes are now. Each address in there is a text of its own
  const steps = did.map(({ says, back }) => [says, back]);
  const kept = lettersOf([steps, [...moved]]);
  // Those that it has taken away are only here
  const gone = did.flatMap(({ back }) => back);
  const facts = gone.reduce(
    (sum, one) => sum + (one.do === "add" ? extentOf(one.box).facts : 0),
    0,
  );
  const pages = Object.keys(places).length;
  const texts = longer(length, changes.length + notes.length + pages) + longer(kept, did.length);
  const bytes = texts + facts + A_PLACE * pages;
  besides.set(stroke, bytes);
  return bytes;
}

/** What a room takes, with all that it leaves out itself. */
export function weightOfRoom(room: Room): number {
  const pages = room.tree.boxes.reduce((sum, page) => {
    const { boxes, letters, facts } = extentOf(page);
    return sum + facts + longer(letters, boxes);
  }, 0);
  const strokes = room.since(0).reduce((sum, one) => sum + besidesIn(one), 0);
  return room.weight + pages + strokes;
}

/** What a room keeps of a stroke that it has refused, with so many letters in its name and in why. */
export const weightOfNo = (letters: number): number => 500 + 2 * letters;

// --- whose that is

/** So many bytes, and whose they are, by the id of the person. */
export interface Own {
  readonly by: string;
  readonly bytes: number;
}
/** The same for everybody who has some. */
export type Shares = ReadonlyMap<string, number>;

/**
 * What a stroke takes, and whose that is. quickdraw-ui, to go with a later version: what a room keeps of a
 * stroke says how much that takes, and only its type doesn't have it.
 */
export function ownOf(kept: Kept & { readonly takes?: number; readonly keeps?: number }): Own {
  const { takes = 0, keeps = 0, before, stroke } = kept;
  const bytes = takes + (before === undefined ? 0 : keeps) + besidesIn(kept);
  return { by: stroke.by.id, bytes };
}

/**
 * Whose an open board is that takes so many bytes. Each of these counts for whoever has drawn it, and all else
 * for whoever has the board open.
 */
export function sharesOf(all: readonly Own[], bytes: number, holder: string): Shares {
  const shares = new Map<string, number>();
  const add = ({ by, bytes: more }: Own): void => {
    shares.set(by, (shares.get(by) ?? 0) + more);
  };
  let rest = Math.max(LEAST, bytes);
  for (const one of all) {
    add(one);
    rest -= one.bytes;
  }
  add({ by: holder, bytes: rest });
  return shares;
}
