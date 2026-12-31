// What the tree makes of the colors that a look gives to it (../looks/look.ts). It knows none itself.
import type { SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import type { Color, Dress } from "../looks/look";

/** All that a look says about it. */
export type TreeColors = Dress["tree"];
// Each look has all of them, or none (`putsOn`)
const isTree = (things: object): things is TreeColors => "trunk" in things;
/** Nothing for a look that has no color for it. Then it's a drawing in thin lines. */
export const colorsIn = ({ things }: SketchRoom["paper"]): TreeColors | undefined =>
  things !== undefined && isTree(things) ? things : undefined;
/** How strong a color is: how much one sees of it, from 0 to 1. */
export const strengthOf = (color: Color): number => (color & 255) / 255;
/** The same color, of which one sees only so much. */
export const seen = (color: Color, much: number): Color =>
  ((color & 0xffffff00) | Math.round((color & 255) * much)) >>> 0;

/** Between two colors, both of which one sees all of. */
export function mixed(from: Color, to: Color, part: number): Color {
  let all = 255;
  for (const by of [24, 16, 8]) {
    const [one, other] = [(from >>> by) & 255, (to >>> by) & 255];
    all |= Math.round(one + (other - one) * part) << by;
  }
  return all >>> 0;
}
/** So many steps it has from one end to the other. Between two of them, nobody sees a difference. */
const STEPS = 63;
/** From 0 to 1. All of its colors are there at once, because each picture asks for a thousand. */
type Ramp = (part: number) => Color;
function rampFrom(colorAt: (part: number) => Color): Ramp {
  const all = Uint32Array.from({ length: STEPS + 1 }, (_, k) => colorAt(k / STEPS));
  return (part) => all[Math.round(Math.min(1, Math.max(0, part)) * STEPS)] ?? 0;
}

/** What light can run through. */
interface Lit {
  readonly rest: Color;
  /** How round it looks. What shines by itself has no shade. */
  readonly round: number;
  /** Its bright middle: 0 is at rest, and 1 is where the light is right now. In a look without any, nobody sees that. */
  readonly core: Ramp;
}
/** What a look makes of the tree, worked out once. */
export interface Dyed {
  readonly trunk: Ramp;
  readonly leaves: Ramp;
  readonly wires: Lit;
  readonly fruits: Lit;
  readonly round: number;
  readonly shines: boolean;
}
/** From here on, a leaf is so bright that it gets the color of the light itself. */
const BRIGHT = 0.8;
const known = new WeakMap<TreeColors, Dyed>();
export function dyed(colors: TreeColors): Dyed {
  const old = known.get(colors);
  if (old !== undefined) return old;
  const [light, spark] = [colors["light on it"], colors["light in it"]];
  const [round, runs] = [strengthOf(light), strengthOf(spark)];
  const lit = (part: "wires" | "fruits", by: number): Lit => {
    const rest = mixed(colors[`${part}, dark`], colors[part], by);
    return {
      ...{ rest, round: round * (1 - 0.8 * runs) },
      core: rampFrom((one) => seen(mixed(rest, spark, (0.3 + 0.7 * one) * runs), runs > 0 ? 1 : 0)),
    };
  };
  const own: Dyed = {
    trunk: rampFrom((part) => mixed(colors["trunk, dark"], colors.trunk, part)),
    leaves: rampFrom((part) =>
      part < BRIGHT
        ? mixed(colors["leaves, dark"], colors.leaves, part / BRIGHT)
        : mixed(colors.leaves, light, ((part - BRIGHT) / (1 - BRIGHT)) * 0.6 * round),
    ),
    ...{ wires: lit("wires", 0.6), fruits: lit("fruits", 0.8) },
    ...{ round, shines: strengthOf(colors["glow of the leaves"]) > 0 },
  };
  known.set(colors, own);
  return own;
}
