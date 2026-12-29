/**
 * What a board takes in memory, in bytes and roughly, and whose that is. quickdraw-ui's `Room` says it for
 * the drawing and its last strokes, and `matters.ts` for the threads. This says it for a board that isn't
 * open yet.
 */

import type { Kept } from "@fitzzero/quickdraw-ui/board";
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

/** How many bytes are whose, by the id of the person. */
export type Shares = ReadonlyMap<string, number>;

/**
 * quickdraw-ui, to go with a later version: what a room keeps of a stroke says how much that takes, and
 * only its type doesn't have it.
 */
function bytesOf(kept: Kept): number {
  const { takes, keeps, before } = { takes: 0, keeps: 0, ...kept };
  return takes + (before === undefined ? 0 : keeps);
}

/**
 * Whose an open board is that takes so many bytes. Each of its last strokes counts for whoever has drawn it,
 * and all else for whoever has the board open.
 */
export function sharesOf(strokes: readonly Kept[], bytes: number, holder: string): Shares {
  const shares = new Map<string, number>();
  const add = (id: string, more: number): void => {
    shares.set(id, (shares.get(id) ?? 0) + more);
  };
  let rest = Math.max(LEAST, bytes);
  for (const one of strokes) {
    const its = bytesOf(one);
    add(one.stroke.by.id, its);
    rest -= its;
  }
  add(holder, rest);
  return shares;
}
