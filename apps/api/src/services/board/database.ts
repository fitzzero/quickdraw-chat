/** The row of a board, and what everything that writes to the database here has in common. */

import type { Start } from "@fitzzero/quickdraw-ui/board";
import { boardStartSchema } from "@project/shared";
import type { db } from "../../db.js";
import { qd } from "../../quickdraw.js";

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

/** Writes a board to its row, if that is still at this stroke. Answers whether it was. */
export async function writeBoard(
  db: Db,
  id: string,
  kept: number,
  { n, text: drawing, ...others }: Start,
): Promise<boolean> {
  const data = { n, drawing, beside: JSON.stringify(others) };
  const write = () => db.board.updateMany({ where: { id, n: kept }, data });
  const { count } = await qd.run(write, { detached: true });
  return count > 0;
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
