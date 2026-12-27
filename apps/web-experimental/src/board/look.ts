// The chosen ink without the names of the boxes, as people see these pages. In a row the
// first line counts, so the one below it is quieter and stands close to it.
import { type Ink, type Skin, inked, withoutNames } from "@fitzzero/quickdraw-ui/skin";

/** `lines` is the address of the box that holds the two lines, with its room above and below. */
function lookOf(ink: Ink, lines: string, first: string, second: string, pad: Skin["over"]): Skin {
  const { dark, ...light } = withoutNames(inked(ink));
  return {
    ...light,
    boxes: {
      [lines]: { ...pad, gap: 2 },
      [`${lines}.${first}`]: { words: { weight: 600 } },
      [`${lines}.${second}`]: { ink: light.paper.hint, words: { size: 13, line: 18 } },
    },
    ...(dark && {
      dark: { ...dark, boxes: { [`${lines}.${second}`]: { ink: dark.paper.hint } } },
    }),
  };
}

/** What opens a board fills its row, up to the dots. They are quieter than what one mostly presses. */
export function boardsLook(ink: Ink): Skin {
  const all = inked(ink);
  const { dark, ...light } = lookOf(ink, "Boards.List.Board.Open", "Name", "About", {
    ...{ pad: [8, 8], line: 0, pressed: all.many?.pressed },
  });
  return {
    ...light,
    boxes: {
      ...light.boxes,
      "Boards.List.Board": { pad: [2, 4], gap: 0 },
      "Boards.List.Board.More": { line: 0, fill: 0 },
      "Boards.List.Board.More.Dots": { words: { size: 20, weight: 700 } },
    },
    ...(dark && {
      dark: {
        ...dark,
        boxes: { ...dark.boxes, "Boards.List.Board.Open": { pressed: all.dark?.many?.pressed } },
      },
    }),
  };
}

export const keysLook = (ink: Ink): Skin =>
  lookOf(ink, "Agents.List.Key.Column", "Called", "About", {});

/** What nobody can press here is as quiet as the second line elsewhere, and all rows are as high as a button. */
export function sharesLook(ink: Ink): Skin {
  const { dark, ...light } = withoutNames(inked(ink));
  return {
    ...light,
    boxes: {
      "Share.About": { ink: light.paper.hint, words: { size: 13, line: 18 } },
      "Share.List.Person.Called": { words: { weight: 600 } },
      "Share.List.Person.Is": { ink: light.paper.hint, pad: [11, 0] },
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
}
