/**
 * Where a box is that a thread points at. quickdraw-ui follows it (`Room.follow`): to another
 * name, to another page, and back when somebody takes back that it was deleted. Another box
 * that gets its name meanwhile isn't it. Here is only what a thread has to know besides.
 */

import { type Change, type Did, entries, type Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Kept, Room, Spot } from "@fitzzero/quickdraw-ui/board";
import { now } from "@fitzzero/quickdraw-ui/unstable";
import type { Row } from "./database.js";

export type { Spot };

/** A pin whose box went before the server started. Nobody can take that back any more. */
const NOWHERE: Spot = { box: "", part: "" };
/** The longest address of a pin's box, as the contract has it for every address that somebody sends. */
export const LONGEST = 2_000;
/** A pin whose box has a longer address than that points at nothing any more. */
export const within = (spot: Spot): Spot =>
  "on" in spot && spot.on.length > LONGEST ? NOWHERE : spot;
/** A page may have missed so many strokes when somebody points at a box there. */
const BEHIND = 20;

const around = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf(".")));
const nameIn = (path: string): string => path.slice(path.lastIndexOf(".") + 1);
const join = (into: string, name: string): string => (into === "" ? name : `${into}.${name}`);
/** Whether a box is this one, or in it. */
export const isIn = (path: string, box: string): boolean =>
  path === box || path.startsWith(`${box}.`);

/** The address of a pin's box, as long as that's there. */
export const whereIs = (spot: Spot): string | undefined => ("on" in spot ? spot.on : undefined);

/** Whether a drawing has a box at exactly this address. */
export const isThere = (tree: Tree, path: string): boolean =>
  entries(tree).some((entry) => entry.path === path);

/** Where the box stands now that was at this address after stroke `n`, unless it's gone. */
export function hereSince(room: Room, path: string, n: number): string | undefined {
  const here = room.since(n).reduce((one, { moved }) => now(one, moved), path);
  return isThere(room.tree, here) ? here : undefined;
}

/**
 * The drawing after stroke `n`, or undefined when nobody has it any more.
 *
 * quickdraw-ui, to go with a later version: it lists all boxes of a page that somebody looks at, and keeps the
 * list as long as the room has the page. So a page that isn't on the board any more is a copy here, and its list
 * goes with whoever looks at it.
 */
export function drawingAt(room: Room, n: number): Tree | undefined {
  const old = room.treeAt(n);
  if (old === undefined || old === room.tree) return old;
  const still = new Set(room.tree.boxes);
  return { ...old, boxes: old.boxes.map((page) => (still.has(page) ? page : { ...page })) };
}

/** Whether a box can be somewhere else after this stroke. Most of them only draw. */
export const canMove = ({ stroke, did }: Pick<Kept, "stroke" | "did">): boolean =>
  stroke.undoes !== undefined ||
  did.some(({ done }) => done.do === "rename" || done.do === "move" || done.do === "remove");

/** Where a change puts a box that wasn't there: a new one, or one from somewhere else or with another name. */
export function landsAt(one: Change): string | undefined {
  if (one.do === "add") return join(one.into ?? "", one.box.name);
  if (one.do === "rename") return join(around(one.box), one.name);
  return one.do === "move" ? join(one.into ?? around(one.box), nameIn(one.box)) : undefined;
}
/** Where the box of a step is after it, when it's another place than before. */
function movedTo({ done }: Did): readonly [from: string, to: string] | undefined {
  if (done.do !== "rename" && done.do !== "move") return undefined;
  return [done.box, landsAt(done) ?? done.box];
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
  // The last drawing that had it
  const missed = [...room.since(room.n - BEHIND)].reverse();
  const last = missed.find((kept) => kept.before !== undefined && isThere(kept.before, on));
  return last && whereIs(room.follow(on, last.stroke.n - 1));
}

/**
 * Finds the boxes of pins that are stored with a board, by the address in their row. That's
 * the one after the last stroke in the board's row, or a later one if the pin is newer.
 */
export function finderIn(room: Room, row: Row): (on: string | null) => Spot {
  const pathsIn = (tree: Tree): Set<string> => new Set(entries(tree).map(({ path }) => path));
  const [stored, open] = [pathsIn(row.tree), pathsIn(room.tree)];
  return (on) => {
    if (on !== null && stored.has(on)) return within(room.follow(on, row.n));
    return on !== null && open.has(on) ? within({ on }) : NOWHERE;
  };
}
