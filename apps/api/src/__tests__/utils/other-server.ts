/**
 * Another server that has a board open as well, as during a deploy. This one sees nothing of it but
 * the board's row. It can be a newer one: then it stores words that this version doesn't know.
 */

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent, type Start } from "@fitzzero/quickdraw-ui/board";
import { testDb, testPrisma } from "@project/db/testing";
import { readBoard } from "../../services/board/database.js";

/** No version knows so many words. */
const LATER = 999;

/** Writes a board to its row, past the server that runs. */
export async function writeRow(id: string, { n, text, ...others }: Start): Promise<void> {
  const data = { n, drawing: text, beside: JSON.stringify(others) };
  await testPrisma.board.update({ where: { id }, data });
}

/** It opens a board as its row is now. */
export async function otherServer(id: string, { isNewer = false } = {}) {
  const room = new Room(await readBoard(testDb, id), Date.now);
  /** Draws there, and stores that. */
  const draw = async (...changes: Change[]): Promise<void> => {
    const sent: Sent = { id: `there ${String(room.n)}`, page: "there", at: room.n, changes };
    const { wrong } = room.take(sent, { id: "dan", name: "Dan" });
    if (wrong.length > 0) throw new Error(wrong.join("\n"));
    await writeRow(id, { ...room.start(), ...(isNewer && { words: LATER }) });
  };
  return { room, draw };
}

/**
 * This server has stopped, and the newer one has the board alone. In a test, that's this version as
 * well. So the row says from now on that this one can read it, and nothing else in there changes.
 */
export async function newerTakesOver(id: string): Promise<void> {
  const start = await readBoard(testDb, id);
  if (start?.words !== LATER) throw new Error("No newer server has written this board");
  const { words } = new Room(undefined, Date.now).start();
  await writeRow(id, { ...start, ...(words !== undefined && { words }) });
}
