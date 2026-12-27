/**
 * Where a box is that a thread points at, stroke by stroke. It follows the box when that
 * gets another name or another page. A box that was deleted is gone, also when another one
 * gets its name later. But when somebody takes the deletion back, it's the same box again.
 *
 * This belongs in quickdraw-ui, whose undo follows boxes in the same way (`nowSince`). It
 * goes once one can ask a `Room` for that.
 */

import { type Did, entries, type Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Kept, Room } from "@fitzzero/quickdraw-ui/board";

/** A box, by its address. */
export interface Spot {
  /** Where it is, or where it was when it went. */
  readonly on: string;
  /** What it went with. Without it, the box is there. */
  readonly gone?: Gone;
}
interface Gone {
  /** The stroke that has deleted it, */
  readonly stroke: string;
  /** and the box that this one was in, or that it was itself. */
  readonly box: string;
}

/** A pin whose box went before the server started. Nobody can take that back any more. */
const NOWHERE: Spot = { on: "", gone: { stroke: "", box: "" } };
/** A page may have missed so many strokes when somebody points at a box there. */
const BEHIND = 20;

const around = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf(".")));
const nameIn = (path: string): string => path.slice(path.lastIndexOf(".") + 1);
const join = (into: string, name: string): string => (into === "" ? name : `${into}.${name}`);
/** Whether a box is this one, or in it. */
const isIn = (path: string, box: string): boolean => path === box || path.startsWith(`${box}.`);

/** Whether a drawing has a box at exactly this address. */
export const isThere = (tree: Tree, path: string): boolean =>
  entries(tree).some((entry) => entry.path === path);

/** Where the box of a step is after it, when it's another place than before. */
function movedTo({ done }: Did): readonly [from: string, to: string] | undefined {
  if (done.do === "rename") return [done.box, join(around(done.box), done.name)];
  if (done.do !== "move") return undefined;
  return [done.box, join(done.into ?? around(done.box), nameIn(done.box))];
}

/** Follows a box through these steps of a stroke. */
function through(on: string, did: readonly Did[], stroke: string): Spot {
  let here = on;
  for (const step of did) {
    const { done } = step;
    if (done.do === "remove" && isIn(here, done.box)) {
      return { on: here, gone: { stroke, box: done.box } };
    }
    const [from, to] = movedTo(step) ?? ["", ""];
    if (from !== "" && isIn(here, from)) here = to + here.slice(from.length);
  }
  return { on: here };
}

/** Whether a box can be somewhere else after this stroke. Most of them only draw. */
export const canMove = ({ stroke, did }: Pick<Kept, "stroke" | "did">): boolean =>
  stroke.undoes !== undefined ||
  did.some(({ done }) => done.do === "rename" || done.do === "move" || done.do === "remove");

/** Where a box is after this stroke. It answers with the same spot when nothing has happened to it. */
export function follow(spot: Spot, { stroke, did }: Pick<Kept, "stroke" | "did">): Spot {
  const { on, gone } = spot;
  if (gone === undefined) {
    const next = through(on, did, stroke.id);
    return next.on === on && next.gone === undefined ? spot : next;
  }
  if (stroke.undoes !== gone.stroke) return spot;
  // The deletion is taken back. The box may come into one that has another name by now
  const back = did.flatMap(({ done }, k) =>
    done.do === "add" && done.box.name === nameIn(gone.box)
      ? [{ k, to: join(done.into ?? "", done.box.name) }]
      : [],
  );
  const mine = back.find(({ to }) => to === gone.box) ?? back[0];
  if (mine === undefined) return spot;
  return through(mine.to + on.slice(gone.box.length), did.slice(mine.k + 1), stroke.id);
}

/** Whether a stroke has drawn at a box, and where the box was before it. */
interface Before {
  readonly isDrawn: boolean;
  /** Nowhere, when it came with this stroke. */
  readonly on?: string;
}
/** Looks back over a stroke, from where the box is after it. */
export function before(on: string, { did }: Pick<Kept, "did">): Before {
  let here = on;
  let isDrawn = false;
  for (const step of [...did].reverse()) {
    const { done } = step;
    if (done.do === "add") {
      const added = join(done.into ?? "", done.box.name);
      if (isIn(here, added)) return { isDrawn: true };
      isDrawn ||= isIn(added, here);
      continue;
    }
    if (!("box" in done)) continue;
    const [from, to] = movedTo(step) ?? [done.box, done.box];
    isDrawn ||= isIn(to, here);
    if (isIn(here, to)) here = from + here.slice(to.length);
  }
  return { isDrawn, on: here };
}

/** Where a box is now that somebody points at, or nowhere when it's gone. Their page may have missed the last strokes. */
export function nowAt(room: Room, on: string): string | undefined {
  if (isThere(room.tree, on)) return on;
  const missed = room.since(room.n - BEHIND);
  // The last drawing that had it
  const back = [...missed].reverse().findIndex((kept) => isThere(kept.before, on));
  if (back === -1) return undefined;
  const spot = missed.slice(missed.length - 1 - back).reduce<Spot>(follow, { on });
  return spot.gone === undefined ? spot.on : undefined;
}

/**
 * Finds the boxes of pins that are stored with a board, by the address in their row. That's
 * the one after the last stroke in the board's row, or a later one if the pin is newer.
 */
export function finderIn(room: Room, stored: number): (on: string | null) => Spot {
  const pathsIn = (tree: Tree): Set<string> => new Set(entries(tree).map(({ path }) => path));
  const now = pathsIn(room.tree);
  const then = pathsIn(room.treeAt(stored) ?? room.tree);
  const later = room.since(stored);
  return (on) => {
    if (on !== null && then.has(on)) return later.reduce<Spot>(follow, { on });
    return on !== null && now.has(on) ? { on } : NOWHERE;
  };
}
