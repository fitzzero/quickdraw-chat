/**
 * Does the strokes again that only this server has, on a board that another
 * server has written meanwhile. It follows each box by its address here and its
 * address there. So it doesn't matter who has renamed or moved a box, and when
 * both have drawn one with the same name, the later one gets the next free name.
 *
 * This belongs in quickdraw-ui, because a page that comes back does the same
 * with what it hasn't sent yet (`Copy.open`). It goes once `Room` can do it.
 */

import { change, type ChangedTree, entries, type Tree } from "@fitzzero/quickdraw-ui/bones";
import { type Moved, Room, type Start, type Stroke } from "@fitzzero/quickdraw-ui/board";
import { fit, follow, followBeside, now } from "@fitzzero/quickdraw-ui/unstable";

/**
 * What a board's row has, as far as this server knows: up to which stroke, and the drawing after
 * that one. A `Room` lets go of old drawings, and this one is needed as long as a stroke isn't stored.
 */
export interface Row {
  readonly n: number;
  readonly tree: Tree;
}

/** A stroke that couldn't be done again, all of it or a part, and why. */
interface Lost {
  readonly stroke: string;
  readonly why: string[];
}

/** The other server's board, `start`, with this one's strokes after `row`. And what the row has now. */
export function again(
  old: Room,
  { n: kept, tree }: Row,
  start: Start,
): { readonly room: Room; readonly row: Row; readonly lost: readonly Lost[] } {
  const room = new Room(start, Date.now);
  const row = { n: room.n, tree: room.tree };
  // When only the answer to a write got lost, the other server knows some of them already: up to
  // where its own run began, or all that the row has
  const [, run] = old.start().runs?.at(-1) ?? [];
  const runs = start.runs ?? [];
  const own = runs.findIndex(([, id]) => id === run);
  const known = own === -1 ? kept : (runs[own + 1]?.[0] ?? start.n);

  const strokes = old.since(kept).map(({ stroke }) => stroke);
  const both = strokes
    .filter(({ n }) => n <= known)
    .reduce((before, { changes }) => change(before, changes).tree, tree);
  const moves = (start.moved ?? [])
    .filter(({ n }) => n > known)
    .map(({ moved }) => new Map(Object.entries(moved)));
  let here = both;
  let there: Moved = new Map(
    entries(both).map(({ path }) => [path, moves.reduce((to, moved) => now(to, moved), path)]),
  );
  const lost: Lost[] = [];
  // Somebody has got an answer to each of them, so none is refused because it takes long
  const { patience } = room;
  room.patience = Infinity;
  for (const stroke of strokes.filter(({ n }) => n > known)) {
    const { why, ...after } = redo(room, stroke, { here, there });
    ({ here, there } = after);
    if (why.length > 0) lost.push({ stroke: stroke.id, why });
  }
  room.patience = patience;
  return { room, row, lost };
}

/** The drawing on this server, and the address of each of its boxes on the other one. */
interface Both {
  readonly here: Tree;
  readonly there: Moved;
}
/** Does one stroke again. */
function redo(room: Room, stroke: Stroke, before: Both): Both & { readonly why: string[] } {
  const { n: _, by, changes, beside, ...sent } = stroke;
  const why: string[] = [];
  let { here, there } = before;
  let { tree } = room;
  const fitted: (typeof changes)[number][] = [];
  for (const one of changes) {
    const gave = new Map<string, string>();
    const said = follow(one, there);
    const some = fit(tree, [said], gave).changes;
    if (some.length === 0) why.push(...change(tree, [said]).wrong.map(({ what }) => what));
    fitted.push(...some);
    const [mine, theirs] = [change(here, [one]), change(tree, some)];
    there = after(there, mine, theirs, gave);
    [here, tree] = [mine.tree, theirs.tree];
  }
  const besides = beside && { beside: followBeside(beside, there) };
  const { wrong } = room.take({ ...sent, at: room.n, changes: fitted, ...besides }, by);
  return { here, there, why: [...why, ...wrong] };
}

/** The addresses after a change. A new box is in the same one as here, under the name it was given. */
function after(there: Moved, mine: ChangedTree, theirs: ChangedTree, gave: Moved): Moved {
  const were = new Map([...there].map(([a, b]) => [now(a, mine.moved), now(b, theirs.moved)]));
  const next = new Map<string, string>();
  for (const { path } of entries(mine.tree)) {
    next.set(path, were.get(path) ?? now(now(path, next), gave));
  }
  return next;
}
