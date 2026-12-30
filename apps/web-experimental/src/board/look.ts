// What a board wears on this device, and what opens at it. That's the chosen ink without the names of the
// boxes, as people see these pages. In a row the first line counts, so the one below it is quieter and
// stands close to it.
import { type Ink, type Skin, bones, inked, withoutNames } from "@fitzzero/quickdraw-ui/skin";
import type { BoardOptions } from "@fitzzero/quickdraw-ui/web/board";
import { dye, keepInk, keptInk } from "../ink";
import { keptLight } from "../looks/light";

/** The ink and the light that somebody has chosen, also for the style sheet around the board. */
export function wearing(): Pick<BoardOptions, "skin" | "ink" | "onInk" | "light"> {
  const [ink, light] = [keptInk(), keptLight()];
  dye(ink);
  if (light !== undefined) document.documentElement.dataset["light"] = light;
  return {
    ...{ skin: bones, ink, light },
    onInk: (chosen) => {
      keepInk(chosen);
      dye(chosen);
    },
  };
}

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
