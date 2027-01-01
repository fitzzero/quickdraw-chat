/**
 * Another server that has a board open as well, as during a deploy. This one sees nothing of it but
 * the board's row. It can be a newer one: then it stores words that this version doesn't know.
 */

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent, type Start } from "@fitzzero/quickdraw-ui/board";
import { testDb, testPrisma } from "@project/db/testing";
import { again } from "../../services/board/again.js";
import { readBoard, type Row } from "../../services/board/database.js";

/** No version knows so many words. */
const LATER = 999;

/** A board, as its row says it. */
const columnsOf = ({ n, text, ...others }: Start) => ({
  n,
  drawing: text,
  beside: JSON.stringify(others),
});

/** Writes a board to its row, past the server that runs, and over whatever that one has stored. */
export async function writeRow(id: string, start: Start): Promise<void> {
  await testPrisma.board.update({ where: { id }, data: columnsOf(start) });
}

/** It opens a board as its row is now. */
export async function otherServer(id: string, { isNewer = false } = {}) {
  let room = new Room(await readBoard(testDb, id), Date.now);
  let row: Row = { n: room.n, tree: room.tree };
  /**
   * As every server (`open-board.ts`), it only writes over what it knows. When the one that runs has stored
   * something meanwhile, the row counts, and the strokes from here are done again on it.
   */
  const store = async (): Promise<void> => {
    const { n, tree } = room;
    const data = columnsOf({ ...room.start(), ...(isNewer && { words: LATER }) });
    const { count } = await testPrisma.board.updateMany({ where: { id, n: row.n }, data });
    if (count > 0) {
      row = { n, tree };
      return;
    }
    const start = await readBoard(testDb, id);
    if (start === undefined) throw new Error("This board is gone");
    const { lost, ...next } = again(room, row, start);
    if (lost.length > 0) throw new Error(lost.flatMap(({ why }) => why).join("\n"));
    ({ room, row } = next);
    await store();
  };
  /** Draws there, and stores that. */
  const draw = async (...changes: Change[]): Promise<void> => {
    const sent: Sent = { id: `there ${String(room.n)}`, page: "there", at: room.n, changes };
    const { wrong } = room.take(sent, { id: "dan", name: "Dan" });
    if (wrong.length > 0) throw new Error(wrong.join("\n"));
    await store();
  };
  return {
    get room(): Room {
      return room;
    },
    draw,
  };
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
