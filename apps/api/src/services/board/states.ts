/**
 * What an agent tends to forget when it draws what a list can look like. It adds "Nothing here
 * yet" for the one that is empty, and the rows still stand there: what names no state is there in
 * every one.
 */

import { type Box, entries, short, type Tree } from "@fitzzero/quickdraw-ui/bones";

const statesOf = ({ inside = [] }: Box): string[] => [
  ...new Set(inside.flatMap(({ onlyIn }) => onlyIn ?? [])),
];

/**
 * The rows that are still there in each state of a box that has got its first ones with this
 * stroke, and the line that changes that.
 */
export function rowsLeftIn(before: Tree, after: Tree): string[] {
  const had = new Set(
    entries(before).flatMap(({ path, box }) => (statesOf(box).length > 0 ? [path] : [])),
  );
  return entries(after).flatMap(({ path, box }) => {
    const states = statesOf(box);
    if (states.length === 0 || had.has(path)) return [];
    const when = `${short(after, path)} is ${states.map((one) => `"${one}"`).join(" or ")}`;
    const rows = (box.inside ?? []).filter(
      ({ many, onlyIn }) => many === true && onlyIn === undefined,
    );
    return rows.map(({ name }) => {
      const row = short(after, `${path}.${name}`);
      return `${row} is still there when ${when}. If it shouldn't be: set ${row}: only in filled`;
    });
  });
}
