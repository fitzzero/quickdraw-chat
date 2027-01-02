/**
 * What an agent tends to forget when it draws what a list can look like. It adds "Nothing here
 * yet" for the one that is empty, and the rows still stand there: what names no state is there in
 * every one.
 */

import { type Box, entries, short, type Tree } from "@fitzzero/quickdraw-ui/bones";

/**
 * The address of the field that this state belongs to. A text for a field that is there `only in wrong` says what
 * is wrong with that field, and the form around it stays as it is. Nothing comes back for any other state. In a box
 * that is for no field, "wrong" is a state like all others.
 *
 * quickdraw-ui, to go with a later version: it reads a drawing like that itself, but exports no function for it.
 */
export const fieldOf = ({ for: field }: Box, state: string): string | undefined =>
  state === "wrong" ? field : undefined;

/** The states that a box can have: all that the boxes in it name. */
const statesOf = ({ inside = [] }: Box): string[] => [
  ...new Set(
    inside.flatMap((box) =>
      [box.onlyIn ?? []].flat().filter((state) => fieldOf(box, state) === undefined),
    ),
  ),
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
