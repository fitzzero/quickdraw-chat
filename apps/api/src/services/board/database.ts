/** What everything that writes a board to the database has in common. */

import type { db } from "../../db.js";

export type Db = typeof db;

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
