/**
 * What an agent draws: its lines, and taking them back. The words for what came of it are in
 * `words.ts`.
 */

import { randomUUID } from "node:crypto";
import { change, type Tree } from "@fitzzero/quickdraw-ui/bones";
import {
  type Beside,
  type Room,
  type Sent,
  tellBoard,
  type Who,
} from "@fitzzero/quickdraw-ui/board";
import { misfits } from "./fits.js";
import { liesFor } from "./rows.js";
import { rowsLeftIn } from "./states.js";
import { answerOf, drawnIn, type Scene, takenBack, wrongIn } from "./words.js";

/** An agent with its pen at a board. */
export interface Pen {
  /** The board as it is before the stroke. */
  readonly room: Room;
  /** The agent's name among the pages, and who it is to the others. */
  readonly name: string;
  readonly who: Who;
  readonly take: (sent: Sent, who: Who) => { readonly wrong: readonly string[] };
}

/** Its answer, once it's told from the board as it is then. */
type Says = (scene: Scene) => string;

/** Draws a stroke, and answers what was wrong with it. */
function draw(
  { name, who, take }: Pen,
  {
    beside,
    ...sent
  }: Omit<Sent, "id" | "page" | "beside"> & { readonly beside: Beside | undefined },
): readonly string[] {
  const isAny = beside !== undefined && Object.keys(beside).length > 0;
  const stroke = { id: randomUUID(), page: name, ...sent, ...(isAny && { beside }) };
  return take(stroke, who).wrong;
}

/** Draws what an agent's lines say, on the drawing that it has seen, and puts things where they say. */
export function drawLines(
  pen: Pen,
  lines: string,
  { at, seen }: { readonly at: number; readonly seen: Tree },
): Says {
  const { room, name } = pen;
  const { n, tree } = room;
  // It takes the lines that are about the board. The others draw
  const lies = liesFor(room, seen, room.since(at, name));
  const { beside, ...board } = tellBoard(lies, lines, randomUUID);
  const { did, wrong: all } = change(seen, board.others);
  // A hint is about a line that is done all the same
  const [unseen, wrong] = [all.filter(({ isHint }) => isHint), all.filter(({ isHint }) => !isHint)];
  const not = draw(pen, { at, changes: did.map(({ done }) => done), beside });
  const [mine] = room.since(n);
  // Without a stroke, what is on the board was like that before, or nothing of it was taken
  const isRefused = mine === undefined && not.length > 0;
  return (scene) =>
    answerOf(scene, {
      did: [...(mine === undefined ? [] : drawnIn(mine)), ...(isRefused ? [] : board.did)],
      unseen: isRefused ? [] : wrongIn(unseen),
      wrong: [...wrongIn([...wrong, ...board.wrong]), ...not],
      left: rowsLeftIn(tree, room.tree),
      misfits: misfits(tree, room.tree),
    });
}

/** Takes back an agent's last stroke that still stands, as a hand does with undo. */
export function takeBack(pen: Pen): Says {
  const { room, name } = pen;
  const { n } = room;
  const plan = room.undo(name);
  const { undoes = "", changes = [], beside, stays = [] } = plan ?? {};
  const isEmpty = changes.length === 0 && beside === undefined;
  // While somebody has a part of it in hand, nothing of it goes, and the next call tries it again
  const wrong = isEmpty ? [] : draw(pen, { at: n, undoes, changes, beside, whole: true });
  const [mine] = room.since(n);
  return (scene) => takenBack(scene, mine, [...stays, ...wrong]);
}
