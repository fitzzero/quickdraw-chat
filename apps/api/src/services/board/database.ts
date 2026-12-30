/**
 * A board in the database: what its row says, and what everything has in common that writes there.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Newer, Start, Stroke } from "@fitzzero/quickdraw-ui/board";
import { boardStartSchema } from "@project/shared";
import type { db } from "../../db.js";

export type Db = typeof db;

/** Reads a board from its row, or answers undefined when it's gone. */
export async function readBoard(db: Db, id: string): Promise<Start | undefined> {
  const row = await db.board.findUnique({
    where: { id },
    select: { n: true, drawing: true, beside: true },
  });
  if (row === null) return undefined;
  const others: unknown = JSON.parse(row.beside);
  return boardStartSchema.parse(
    Object.assign({ beside: {} }, others, { n: row.n, text: row.drawing }),
  );
}

/**
 * What the row of an open board has, as far as this server knows: up to which stroke, and the drawing
 * after that one. A `Room` lets go of old drawings, and this one is needed as long as a stroke isn't
 * stored.
 */
export interface Row {
  readonly n: number;
  readonly tree: Tree;
}

// --- one after the other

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

// --- a row that a newer server has written, as during a deploy

/**
 * What a page hears then in the place of the board, because this version can't read all of it. It
 * keeps what it hasn't sent until the newer server comes.
 */
export const NEWER: Newer = { isNewer: true };

/** What an agent reads then. It has no connection that stays, so its next call finds the newer server. */
export const NEWER_STARTS =
  "A newer version of the app is just starting, and this board waits for it. Call again in a minute.";

/** Refuses a stroke or a word. That's an error and no answer, so whoever has sent it keeps it. */
export function waitForNewer(): never {
  throw new QuickdrawError("CONFLICT", NEWER_STARTS);
}

// --- the last strokes by their ids, so that one which comes again is drawn only once

/**
 * So many are known, also after a restart. quickdraw-ui's own `Start` has 48 of them. But a page can
 * have had no line for longer than the others need for that.
 */
export const KNOWN = 400;

/** An id only counts together with its page. What an older version has stored doesn't say that one. */
export type Drawn = Pick<Stroke, "id"> & { readonly page?: string | undefined };

/** The last strokes of a stored board, up to its newest one. */
export function drawnIn({ n, done = [], from = {} }: Start): readonly Drawn[] {
  const first = n - done.length + 1;
  return done.map((id, k) => ({ id, page: from[first + k] }));
}

/** The same with these as well. */
export const andThen = (drawn: readonly Drawn[], strokes: readonly Stroke[]): readonly Drawn[] =>
  [...drawn, ...strokes.map(({ id, page }) => ({ id, page }))].slice(-KNOWN);

/** The page that an id says by itself: a page calls its strokes `page:run:count`. */
const pageIn = (id: string): string => id.split(":").slice(0, -2).join(":");

/** The same as a board says it whose newest stroke is `n`. */
export function doneSaid(drawn: readonly Drawn[], n: number): Pick<Start, "done" | "from"> {
  const first = n - drawn.length + 1;
  const pages = drawn.flatMap(({ id, page }, k) =>
    page === undefined || page === pageIn(id) ? [] : [[first + k, page] as const],
  );
  return { done: drawn.map(({ id }) => id), from: Object.fromEntries(pages) };
}
