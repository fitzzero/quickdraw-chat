// The bones without the names of the boxes. In a row of the list the title
// counts, so the line below it is quieter and stands close to it.
import { type Skin, bones, withoutNames } from "@fitzzero/quickdraw-ui/skin";

const ROW = "Boards.List.Board";
const { dark, ...light } = withoutNames(bones);

export const look: Skin = {
  ...light,
  boxes: {
    [ROW]: { pad: [10, 12], gap: 2 },
    [`${ROW}.Name`]: { words: { weight: 600 } },
    [`${ROW}.About`]: { ink: light.paper.hint, words: { size: 13, line: 18 } },
  },
  ...(dark && {
    dark: { ...dark, boxes: { [`${ROW}.About`]: { ink: dark.paper.hint } } },
  }),
};
