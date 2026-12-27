// The bones without the names of the boxes, as people see these pages. In a row the
// first line counts, so the one below it is quieter and stands close to it.
import { type Skin, bones, withoutNames } from "@fitzzero/quickdraw-ui/skin";

const { dark, ...light } = withoutNames(bones);

/** `lines` is the address of the box that holds the two lines, with its room above and below. */
const lookOf = (lines: string, first: string, second: string, pad: Skin["over"]): Skin => ({
  ...light,
  boxes: {
    [lines]: { ...pad, gap: 2 },
    [`${lines}.${first}`]: { words: { weight: 600 } },
    [`${lines}.${second}`]: { ink: light.paper.hint, words: { size: 13, line: 18 } },
  },
  ...(dark && {
    dark: { ...dark, boxes: { [`${lines}.${second}`]: { ink: dark.paper.hint } } },
  }),
});

export const look = lookOf("Boards.List.Board", "Name", "About", { pad: [10, 12] });
export const keysLook = lookOf("Agents.List.Key.Column", "Called", "About", {});
