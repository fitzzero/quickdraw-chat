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

const boardsLook = lookOf("Boards.List.Board.Open", "Name", "About", {
  ...{ pad: [8, 8], line: 0, pressed: light.many?.pressed },
});
/** What opens a board fills its row, up to the dots. They are quieter than what one mostly presses. */
export const look: Skin = {
  ...boardsLook,
  boxes: {
    ...boardsLook.boxes,
    "Boards.List.Board": { pad: [2, 4], gap: 0 },
    "Boards.List.Board.More": { pad: 0, high: 44, line: 0, fill: 0 },
    "Boards.List.Board.More.Dots": { words: { size: 20, weight: 700 } },
  },
  ...(boardsLook.dark && {
    dark: {
      ...boardsLook.dark,
      boxes: {
        ...boardsLook.dark.boxes,
        "Boards.List.Board.Open": { pressed: dark?.many?.pressed },
      },
    },
  }),
};
export const keysLook = lookOf("Agents.List.Key.Column", "Called", "About", {});
/** What nobody can press here is as quiet as the second line elsewhere, and all rows are as high as a button. */
export const sharesLook: Skin = {
  ...light,
  boxes: {
    "Share.About": { ink: light.paper.hint, words: { size: 13, line: 18 } },
    "Share.List.Person.Called": { words: { weight: 600 } },
    "Share.List.Person.Is": { ink: light.paper.hint, pad: [11, 0] },
    "Share.List.Person.Off": { pad: 0, high: 44 },
    "Share.List.Person.Off.Cross": { ink: light.kinds.button?.ink, words: { size: 22 } },
  },
  ...(dark && {
    dark: {
      ...dark,
      boxes: {
        "Share.About": { ink: dark.paper.hint },
        "Share.List.Person.Is": { ink: dark.paper.hint },
        "Share.List.Person.Off.Cross": { ink: dark.kinds.button?.ink },
      },
    },
  }),
};
