/**
 * Does the strokes again that only this server has, on a board that another
 * server has written meanwhile. It follows each box by its address here and its
 * address there. So it doesn't matter who has renamed or moved a box, and when
 * both have drawn one with the same name, the later one gets the next free name.
 *
 * This belongs in quickdraw-ui, because a page that comes back does the same
 * with what it hasn't sent yet (`Copy.open`). It goes once `Room` can do it.
 */

import { type Answer, change, entries } from "@fitzzero/quickdraw-ui/bones";
import {
  fit,
  follow,
  followBeside,
  type Kept,
  type Moved,
  now,
  Room,
  type Start,
} from "@fitzzero/quickdraw-ui/board";

/** A stroke that couldn't be done again, all of it or a part, and why. */
interface Lost {
  readonly stroke: string;
  readonly why: string[];
}

/** The other server's board with this one's strokes after `kept`, the last one that the row had. */
export function again(old: Room, kept: number, start: Start): { room: Room; lost: Lost[] } {
  // When only the answer to a write got lost, the other server knows some of them already: up to
  // where its own run began, or all that the row has
  const [, run] = old.start().runs?.at(-1) ?? [];
  const runs = start.runs ?? [];
  const own = runs.findIndex(([, id]) => id === run);
  const known = own === -1 ? kept : (runs[own + 1]?.[0] ?? start.n);

  const moves = (start.moved ?? [])
    .filter(({ n }) => n > known)
    .map(({ moved }) => new Map(Object.entries(moved)));
  const both = entries(old.treeAt(known) ?? old.tree);
  let there: Moved = new Map(both.map(({ path }) => [path, moves.reduce(now, path)]));
  const room = new Room(start);
  const lost: Lost[] = [];
  for (const one of old.since(known)) {
    const { why, next } = redo(room, one, there);
    there = next;
    if (why.length > 0) lost.push({ stroke: one.stroke.id, why });
  }
  return { room, lost };
}

/** Does one stroke again. `there` has the address of each box there, by the one it has here. */
function redo(room: Room, { stroke, before }: Kept, there: Moved): { why: string[]; next: Moved } {
  const { n: _, by, changes, beside, ...sent } = stroke;
  const why: string[] = [];
  let [next, here, tree] = [there, before, room.tree];
  const fitted: (typeof changes)[number][] = [];
  for (const one of changes) {
    const gave = new Map<string, string>();
    const said = follow(one, next);
    const some = fit(tree, [said], gave).changes;
    if (some.length === 0) why.push(...change(tree, [said]).wrong.map(({ what }) => what));
    fitted.push(...some);
    const [mine, theirs] = [change(here, [one]), change(tree, some)];
    next = after(next, mine, theirs, gave);
    [here, tree] = [mine.tree, theirs.tree];
  }
  const besides = beside && { beside: followBeside(beside, next) };
  const { wrong } = room.take({ ...sent, at: room.n, changes: fitted, ...besides }, by);
  return { why: [...why, ...wrong], next };
}

/** The addresses after a change. A new box is in the same one as here, under the name it was given. */
function after(there: Moved, mine: Answer, theirs: Answer, gave: Moved): Moved {
  const were = new Map([...there].map(([a, b]) => [now(a, mine.moved), now(b, theirs.moved)]));
  const next = new Map<string, string>();
  for (const { path } of entries(mine.tree)) {
    next.set(path, were.get(path) ?? now(now(path, next), gave));
  }
  return next;
}
