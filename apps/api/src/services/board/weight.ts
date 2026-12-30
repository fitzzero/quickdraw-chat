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

// --- quickdraw-ui, to go with a later version: `Room.weight` leaves out how long an address is, and where a
// stroke has put pages. That's little on most boards. But a room keeps the whole address of each box, and all
// that a stroke has said.

/** So much a letter takes when they aren't all Latin ones. */
const IN_MEMORY = 2;
/** What the room says for a box, or for each part of a stroke, has room for so many bytes of that. */
const SHORT = 180;
/** So much a stroke keeps of a page that it has put somewhere: where it is, and where it was. */
export const A_PLACE = 245;

/** What so many letters take beyond that, in so many boxes or parts of a stroke. */
export const longer = (letters: number, parts: number): number =>
  Math.max(0, IN_MEMORY * letters - SHORT * parts);

/** A box with all that is in it. */
interface Extent {
  readonly boxes: number;
  /** How far each of them is in this one, all added up, */
  readonly levels: number;
  /** and how many letters their addresses have from this one on. */
  readonly letters: number;
}
const known = new WeakMap<Box, Extent>();
/** No box ever changes: after a change, it's another one. So each is only looked at once. */
export function extentOf(box: Box): Extent {
  const { name, inside = [] } = box;
  if (inside.length === 0) return { boxes: 1, levels: 0, letters: name.length };
  const before = known.get(box);
  if (before !== undefined) return before;
  let [boxes, levels, letters] = [1, 0, 0];
  for (const one of inside) {
    const its = extentOf(one);
    boxes += its.boxes;
    levels += its.levels + its.boxes;
    // with the dot before each
    letters += its.letters + its.boxes;
  }
  const all = { boxes, levels, letters: letters + boxes * name.length };
  known.set(box, all);
  return all;
}

const besides = new WeakMap<Stroke, number>();
/** What a stroke keeps besides what the room says. */
function besidesIn(stroke: Stroke): number {
  const before = besides.get(stroke);
  if (before !== undefined) return before;
  const { changes, beside: { places = {}, notes = [] } = {} } = stroke;
  // The boxes that it has brought are on the board, and count there
  const { length } = JSON.stringify(stroke, (key, value: unknown) =>
    key === "box" && typeof value === "object" ? undefined : value,
  );
  const pages = Object.keys(places).length;
  const bytes = A_PLACE * pages + longer(length, changes.length + notes.length + pages);
  besides.set(stroke, bytes);
  return bytes;
}

/** What a room takes, with all that it leaves out itself. */
export function weightOfRoom(room: Room): number {
  const far = room.tree.boxes.reduce((sum, page) => {
    const { boxes, letters } = extentOf(page);
    return sum + longer(letters, boxes);
  }, 0);
  const kept = room.since(0).reduce((sum, { stroke }) => sum + besidesIn(stroke), 0);
  return room.weight + far + kept;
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
export function ownOf(kept: Kept): Own {
  const { takes, keeps, before, stroke } = { takes: 0, keeps: 0, ...kept };
  const bytes = takes + (before === undefined ? 0 : keeps) + besidesIn(stroke);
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
