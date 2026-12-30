/** Long talks beside the drawing of a board. As long as that's open, the server has them in its memory. */

import { testPrisma } from "@project/db/testing";

/** How many words an open board knows of each thread. */
const WORDS = 20;

/** Somebody has begun so many threads there, and said a lot in each. */
export async function addThreads(boardId: string, userId: string, many: number): Promise<void> {
  const by = { userId, name: "Ada", isAgent: false };
  const ids = Array.from({ length: many }, (_, k) => `${boardId} ${String(k)}`);
  await testPrisma.boardThread.createMany({
    data: ids.map((id) => ({ id, boardId, title: "Is that all?", ...by })),
  });
  await testPrisma.boardWord.createMany({
    data: ids.flatMap((threadId) =>
      Array.from({ length: WORDS }, (_, k) => ({
        ...{ id: `${threadId} ${String(k)}`, threadId, ...by, pins: [] },
        says: "There is more to say. ".repeat(30),
        createdAt: new Date(1_000 * k),
      })),
    ),
  });
}
