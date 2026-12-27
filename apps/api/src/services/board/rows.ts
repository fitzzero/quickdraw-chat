/**
 * How a board lies: its pages in rows with a heading beside each, and other sentences.
 * An agent says that in words and never counts in pixels, and quickdraw-ui knows what the
 * words mean (`tellBoard`, `rowsOf`). Here is what it has to be told about a board: how
 * large each page is, and which one an agent means by a name.
 */

import { change, type Tree } from "@fitzzero/quickdraw-ui/bones";
import {
  type Beside,
  type BoardRow,
  type Kept,
  type Lies,
  now,
  type Room,
  rowsOf,
  type Who,
} from "@fitzzero/quickdraw-ui/board";
import { sizeOf } from "./fits.js";

/** The rows of a board from above to below. A single one says nothing that the drawing doesn't say. */
export function rowsOn({ tree, places, notes }: Room): readonly BoardRow[] {
  const rows = rowsOf({ tree, places, notes, sizeOf });
  return rows.length > 1 ? rows : [];
}

/**
 * How a board lies now, for an agent that has missed these strokes. Its lines are about
 * the pages that it has seen. So one that's called something else by now has its old name
 * here, unless that is another page's.
 */
export function liesFor(room: Room, seen: Tree, missed: readonly Kept[]): Lies {
  const back = seen.boxes.flatMap(({ name }) => {
    const box = missed.reduce((one, { moved }) => now(one, moved), name);
    return box === name ? [] : [{ do: "rename", box, name } as const];
  });
  const { tree, moved } = change(room.tree, back);
  return {
    tree,
    places: new Map([...room.places].map(([page, place]) => [now(page, moved), place])),
    notes: room.notes,
    sizeOf,
  };
}

/** What an agent's lines do beside the drawing, in its name. A sentence without one would be a question. */
export function signed({ places, notes }: Beside, { name }: Who): Beside | undefined {
  if (places === undefined && notes === undefined) return undefined;
  return {
    ...(places && { places }),
    ...(notes && {
      notes: notes.map((note) => (note.says === null ? note : { by: name, ...note })),
    }),
  };
}
