// What the snakes make of the colors that a look gives to them (../looks/look.ts). In the bones there are none, and then
// each snake is a thin line in the ink of the page.
import type { SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import type { Color, Dress } from "../looks/look";

export type SnakeColors = Dress["snakes"];

const isSnakes = (things: object): things is SnakeColors => "snake, first" in things;

/** Nothing for a look that has no colors for them, such as Bones. */
export const colorsIn = ({ things }: SketchRoom["paper"]): SnakeColors | undefined =>
  things !== undefined && isSnakes(things) ? things : undefined;

/** How much one sees of a color, from 0 to 1. */
const strengthOf = (color: Color): number => (color & 255) / 255;

/** The same color, of which one sees only so much. */
export const seen = (color: Color, much: number): Color => {
  const clamped = Math.max(0, Math.min(1, much));
  return ((color & 0xffffff00) | Math.round((color & 255) * clamped)) >>> 0;
};

/** Between two colors, including how much one sees of each. */
export function mixed(from: Color, to: Color, part: number): Color {
  const p = Math.max(0, Math.min(1, part));
  let all = 0;
  for (const by of [24, 16, 8, 0]) {
    const one = (from >>> by) & 255;
    const other = (to >>> by) & 255;
    all |= Math.round(one + (other - one) * p) << by;
  }
  return all >>> 0;
}

export interface DyedSnakes {
  readonly tones: readonly Color[];
  readonly eyes: Color;
  readonly pupil: Color;
  readonly wings: Color;
  readonly wingtips: Color;
  readonly shadow: Color;
  readonly foldLight: Color;
  readonly round: number;
  readonly glow: number;
  readonly folds: number;
  readonly pace: number;
}

const known = new WeakMap<SnakeColors, DyedSnakes>();

export function dyed(colors: SnakeColors): DyedSnakes {
  const old = known.get(colors);
  if (old !== undefined) return old;
  const round = strengthOf(colors["light on a snake"]);
  const glow = strengthOf(colors["glow of a snake"]);
  const folds = strengthOf(colors["folds of a snake"]);
  const pace = folds > 0 ? 38 : round > 0.5 ? 44 : 30;
  const own: DyedSnakes = {
    tones: [
      colors["snake, first"],
      colors["snake, second"],
      colors["snake, third"],
      colors["snake, fourth"],
      colors["snake, fifth"],
      colors["snake, sixth"],
    ],
    eyes: colors["snake, eyes"],
    pupil: folds > 0 ? 0x2b2a3aff : 0x10101cff,
    wings: colors["snake, wings"],
    wingtips: colors["snake, wingtips"],
    shadow: colors["shadow of a snake"],
    foldLight: colors["folds of a snake"] | 0xff,
    round,
    glow,
    folds,
    pace,
  };
  known.set(colors, own);
  return own;
}

/** Half the width of a body in this look, for finding its way. Thin lines keep the same room as a body. */
export function halfWidthOf(colors: SnakeColors | undefined, isPhone: boolean): number {
  if (colors !== undefined && strengthOf(colors["folds of a snake"]) > 0) {
    return isPhone ? 5.2 : 6.8;
  }
  return isPhone ? 3.8 : 5;
}
