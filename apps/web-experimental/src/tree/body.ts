// The real tree: its roots and branches are round, its wires have light in them, and its crown is made of leaves (crown.ts). A
// camera of its own turns all of that. A page only asks for this file once the engine draws (tree.ts).
import type { Pencil, Point, SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import type { Color, TreeColors } from "../looks/look";
import { type Dyed, dyed, seen, strengthOf } from "./colors";
import { crownIn } from "./crown";
import { BALLS, CLUMPS, RINGS, type Stem, TRUNK, WIRES } from "./figure";
import {
  type Camera,
  type Knot,
  LIGHT,
  type Pose,
  type Three,
  cameraFor,
  knotsOf,
  lineOf,
  scaleIn,
  sidesOf,
} from "./plain";

// --- made once

/** A soft bend through all of these points, with so many steps from one to the next. */
const STEPS = 2;
function bent(knots: readonly Knot[]): Knot[] {
  const numbers = knots.map(({ at, thick }) => [...at, thick]);
  const last = numbers.length - 1;
  const on = (k: number, t: number, which: number): number => {
    const at = (by: number): number => numbers[Math.min(last, Math.max(0, k + by))]?.[which] ?? 0;
    const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
    const [once, twice, thrice] = [c - a, 2 * a - 5 * b + 4 * c - d, 3 * b - a - 3 * c + d];
    return (2 * b + once * t + twice * t ** 2 + thrice * t ** 3) / 2;
  };
  return Array.from({ length: last * STEPS + 1 }, (_, n) => {
    const k = Math.min(last - 1, Math.floor(n / STEPS));
    const t = n / STEPS - k;
    return { at: [on(k, t, 0), on(k, t, 1), on(k, t, 2)], thick: Math.max(0.2, on(k, t, 3)) };
  });
}
const [BARK, WIRE, RING] = [
  TRUNK.map((stem) => bent(knotsOf(stem))),
  WIRES.map(knotsOf),
  RINGS.map(knotsOf),
];
/** For what is soft, such as a shadow. Nobody sees a corner in that. */
const SOFT = [...TRUNK.map(knotsOf), ...WIRE, ...RING].map((knots) => ({
  knots,
  thick: knots.reduce((sum, { thick }) => sum + thick, 0) / knots.length,
}));

/** A point that light runs through, and how far that is from the roots. */
interface Mark {
  readonly at: Three;
  readonly far: number;
}
interface Course {
  readonly part: "wires" | "fruits";
  readonly thick: number;
  readonly marks: readonly Mark[];
}
/** No piece of a wire is longer than this, so one sees light run through it. */
const LONG = 12;
function courseOf(part: Course["part"], stem: Stem): Course {
  const knots = knotsOf(stem);
  let far = stem.from;
  const marks = knots.flatMap(({ at }, k): Mark[] => {
    const [from, start] = [knots[k - 1]?.at ?? at, far];
    const long = Math.hypot(at[0] - from[0], at[1] - from[1]);
    far += long;
    const count = Math.max(1, Math.ceil(long / LONG));
    return Array.from({ length: count }, (_, n) => {
      const by = (n + 1) / count;
      const on = (which: 0 | 1 | 2): number => from[which] + (at[which] - from[which]) * by;
      return { at: [on(0), on(1), on(2)], far: start + long * by };
    });
  });
  return { part, thick: knots[0]?.thick ?? 0, marks };
}
const COURSES: readonly Course[] = [
  ...WIRES.map((stem) => courseOf("wires", stem)),
  ...RINGS.map((stem) => courseOf("fruits", stem)),
];

// --- one picture

/** Two waves of light run from the roots into the fruits, one after the other. */
function sparkAt(far: number, time: number): number {
  const go = (by: number, start: number): number => {
    const at = (far - time * 62 + start) % by;
    return at < 0 ? at + by : at;
  };
  const [one, other] = [go(150, 0), go(210, 97)];
  const head = Math.exp(-((150 - one) ** 2) / 90) + 0.8 * Math.exp(-((210 - other) ** 2) / 60);
  return head + 0.55 * Math.exp(-one / 16) + 0.4 * Math.exp(-other / 12);
}

/** Now, and what all parts of one picture need. */
interface Now {
  readonly pen: Pencil;
  readonly see: Camera;
  readonly scale: number;
  readonly time: number;
  /** How much one sees of the tree, from 0 to 1. */
  readonly much: number;
}
/**
 * What lies below it. A look has either a shadow for that, or light. Both are the same shapes, so the one glides into the other
 * when another look comes. And all looks draw as many of them, also those that nobody sees.
 */
function drawBelow({ pen, see, scale, time, much }: Now, colors: TreeColors): void {
  const shadow = colors["its shadow"];
  const isDark = strengthOf(shadow) > 0;
  const [across, down] = isDark ? [11 * scale, 15 * scale] : [0, 0];
  const below = ([x, y]: Point): Point => [x + across, y + down];
  const soft = (ink: Color, far: number) => ({
    ...{ ink: seen(ink, much), thick: 0, shine: 1, covers: isDark ? 1 : 0 },
    // Nobody pays for the wide light of what isn't there
    glow: strengthOf(ink) > 0 ? far * scale : 1,
  });
  for (const [k, { knots, thick }] of SOFT.entries()) {
    const light = k < BARK.length ? 0 : colors["glow of the wires"];
    const line = lineOf(knots, see).map(below);
    pen.line(line, isDark ? soft(shadow, thick + 4) : soft(light, thick + 10));
  }
  const light = seen(colors["glow of the leaves"], 0.8 + 0.2 * Math.sin(time * 0.9));
  for (const { at, size } of CLUMPS) {
    const [middle, wide] = [below(see([...at, 4])), size[0]];
    pen.beam(middle, middle, isDark ? soft(seen(shadow, 0.9), wide + 5) : soft(light, wide + 22));
  }
}

/** Roots, branches and the trunk. The side that looks to the light is bright, and the other one lies in the shade. */
function drawBark({ pen, see, scale, much }: Now, { trunk, round }: Dyed): void {
  for (const knots of BARK) {
    const line = lineOf(knots, see);
    const [one, other] = sidesOf(knots, line, scale);
    const [[a, b], [c, d]] = [line[0] ?? [0, 0], line.at(-1) ?? [0, 0]];
    const lit = ((b - d) * LIGHT[0] + (c - a) * LIGHT[1]) / (Math.hypot(c - a, d - b) || 1);
    const [bright, dark] = lit > 0 ? [one, other] : [other, one];
    const by = Math.abs(lit) * round;
    pen.sheet(bright, dark, {
      ink: seen(trunk(0.66 + 0.6 * by), much),
      until: seen(trunk(0.58 - 0.9 * by), much),
    });
    // It's round, so right at its side it's a bit darker again. A thin branch is too thin for that
    if ((knots[0]?.thick ?? 0) < 4 && !knots.some(({ thick }) => thick > 4)) continue;
    const inside = bright.map(([x, y], k): Point => {
      const [u, v] = dark[k] ?? [x, y];
      return [x + (u - x) * 0.36, y + (v - y) * 0.36];
    });
    const shade = trunk(0.3);
    pen.sheet(bright, inside, { ink: seen(shade, 0.7 * by * much), until: seen(shade, 0) });
  }
}
/** Wires and what hangs at them, each with the light that runs through it. */
function drawWires({ pen, see, scale, time, much }: Now, dye: Dyed): void {
  const { wires, fruits } = dye;
  for (const [k, knots] of [...WIRE, ...RING].entries()) {
    const own = k < WIRE.length ? wires : fruits;
    const thick = (knots[0]?.thick ?? 0) * 2 * scale;
    pen.line(lineOf(knots, see), { ink: seen(own.rest, much), thick, deep: own.round });
  }
  for (const { at, deep, size, from } of BALLS) {
    const [point, light] = [see([...at, deep]), fruits.core(sparkAt(from, time))];
    const ball = { ink: seen(fruits.rest, much), thick: size * 2 * scale, deep: fruits.round };
    pen.beam(point, point, ball);
    pen.beam(point, point, { ink: seen(light, much), thick: size * 1.1 * scale });
  }
  for (const { part, thick, marks } of COURSES) {
    let before: { readonly point: Point; readonly ink: Color } | undefined;
    for (const { at, far } of marks) {
      const next = { point: see(at), ink: seen(dye[part].core(sparkAt(far, time)), much) };
      if (before) {
        const line = { ink: before.ink, until: next.ink, thick: thick * 0.9 * scale };
        pen.beam(before.point, next.point, line);
      }
      before = next;
    }
  }
}

export interface Moment {
  readonly pose: Pose;
  /** How much one sees of the tree, from 0 to 1. */
  readonly much: number;
  /** Another look comes, and the old one glides into it. So all leaves keep their order. */
  readonly isHeld: boolean;
}
/** Draws all of it into this room. */
export function drawBody(pen: Pencil, room: SketchRoom, colors: TreeColors, moment: Moment): void {
  const { pose, much } = moment;
  const now = { pen, see: cameraFor(room, pose), scale: scaleIn(room), time: pose.time, much };
  const dye = dyed(colors);
  const crown = crownIn(pen, room, dye, moment);
  drawBelow(now, colors);
  crown.back();
  drawBark(now, dye);
  drawWires(now, dye);
  crown.front();
}
