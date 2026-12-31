// The tree in a few lines. That's what stands in the HTML, where the real one would be thirty times as much, on paper, and
// where there's no graphics card. And in a look without colors for it, it's a drawing in thin lines from beginning to end.
import { type Pencil, type Point, type SketchRoom, faded } from "@fitzzero/quickdraw-ui/sketch";
import type { Color } from "../looks/look";
import { type TreeColors, mixed } from "./colors";
import { BALLS, CLUMPS, type Clump, RINGS, type Stem, TRUNK, WIRES } from "./figure";

/** How it stands: turned to its side and to us, in radians, and at which second of its life. */
export interface Pose {
  readonly turn: number;
  readonly over: number;
  readonly time: number;
}
export const AT_REST: Pose = { turn: 0, over: 0, time: 0 };
/**
 * So many units are as high as its box. The tree itself has 226 of them. The rest is room for its light, and more of it below,
 * where its shadow lies.
 */
const HIGH = 272;
/** What stands in the middle of the box. And so far from it the eye is. */
export const [MIDDLE_X, MIDDLE_Y, EYE] = [127, 130, 900];
type Size = Pick<SketchRoom, "wide" | "high">;
export const scaleIn = ({ high }: Pick<Size, "high">): number => high / HIGH;
/** It breathes: a bit larger, and a bit smaller. */
export const breathAt = (time: number): number => 1 + 0.008 * Math.sin(time * 0.9);

export type Three = readonly [x: number, y: number, z: number];
/** Light comes from the left and from above, and a bit from the front. */
export const LIGHT: Three = [-0.5, -0.66, 0.56];
/** Where one sees a point of it. */
export type Camera = (point: Three) => Point;
export function cameraFor(room: Size, { turn, over, time }: Pose): Camera {
  const [ca, sa, cb, sb] = [Math.cos(turn), Math.sin(turn), Math.cos(over), Math.sin(over)];
  const scale = scaleIn(room) * breathAt(time);
  return ([x, y, z]) => {
    const [across, down] = [x - MIDDLE_X, y - MIDDLE_Y];
    const near = z * ca - across * sa;
    const by = (scale * EYE) / (EYE - near * cb - down * sb);
    return [
      room.wide / 2 + (across * ca + z * sa) * by,
      room.high / 2 + (down * cb - near * sb) * by,
    ];
  };
}

/** A point of a stem, and how thick that is there: from its middle to its side. */
export interface Knot {
  readonly at: Three;
  readonly thick: number;
}
export function knotsOf({ way, deep: [from, to] }: Stem): readonly Knot[] {
  const count = way.length / 3;
  return Array.from({ length: count }, (_, k) => {
    const [x = 0, y = 0, thick = 0] = way.slice(3 * k, 3 * k + 3);
    return { at: [x, y, from + ((to - from) * k) / (count - 1)], thick };
  });
}
export const lineOf = (knots: readonly Knot[], see: Camera): Point[] =>
  knots.map(({ at }) => see(at));
/** Both sides of a branch, whose middle one sees along this line. */
export function sidesOf(
  knots: readonly Knot[],
  line: readonly Point[],
  scale: number,
): readonly [Point[], Point[]] {
  const sides: [Point[], Point[]] = [[], []];
  for (const [k, { thick }] of knots.entries()) {
    const [x, y] = line[k] ?? [0, 0];
    const [[a, b], [c, d]] = [line[k - 1] ?? [x, y], line[k + 1] ?? [x, y]];
    const by = (thick * scale) / (Math.hypot(c - a, d - b) || 1);
    const [across, down] = [(b - d) * by, (c - a) * by];
    sides[0].push([x + across, y + down]);
    sides[1].push([x - across, y - down]);
  }
  return sides;
}

const [TRUNKS, LINES] = [TRUNK.map(knotsOf), [...WIRES, ...RINGS].map(knotsOf)];
/** A round line around a part of the crown. A hand has drawn it, so it isn't quite even. */
function around({ at: [x, y], size: [wide, high], deep }: Clump, k: number, see: Camera): Point[] {
  return Array.from({ length: 41 }, (_, step) => {
    const turn = (step / 40) * Math.PI * 2;
    const far = 1 + 0.035 * Math.sin(3 * turn + 2 * k);
    return see([x + Math.cos(turn) * wide * far, y + Math.sin(turn) * high * far, deep]);
  });
}
/** All of it in thin lines of one color. */
export function drawLines(pen: Pencil, room: SketchRoom, ink: Color, pose: Pose): void {
  const [see, scale] = [cameraFor(room, pose), scaleIn(room)];
  const line = { ink, thick: Math.max(1, 1.2 * scale) };
  const soft = { ...line, ink: faded(ink, 0.6) };
  for (const [k, clump] of CLUMPS.entries()) pen.line(around(clump, k, see), soft);
  for (const knots of [...TRUNKS, ...LINES]) pen.line(lineOf(knots, see), line);
  for (const { at, deep, size } of BALLS) {
    const [x, y] = see([...at, deep]);
    const round = Array.from({ length: 13 }, (_, k): Point => {
      const turn = (k / 6) * Math.PI;
      return [x + Math.cos(turn) * size * 0.8 * scale, y + Math.sin(turn) * size * 0.8 * scale];
    });
    pen.line(round, line);
  }
}

/** Its parts as flat shapes in one color each. `much` is how much one sees of it. */
export function drawPlain(pen: Pencil, room: SketchRoom, colors: TreeColors, much = 1): void {
  const [see, scale] = [cameraFor(room, AT_REST), scaleIn(room)];
  const inkOf = (part: "trunk" | "leaves" | "wires" | "fruits", light: number): Color =>
    faded(mixed(colors[`${part}, dark`], colors[part], light), much);
  const bark = inkOf("trunk", 0.6);
  for (const knots of TRUNKS) {
    pen.sheet(...sidesOf(knots, lineOf(knots, see), scale), { ink: bark });
  }
  for (const { at, size, deep } of CLUMPS) {
    const [[x, y], [wide, high]] = [at, size];
    // What is further out of the page is brighter
    const ink = inkOf("leaves", 0.42 + deep / 90);
    const far = Math.max(0, wide - high);
    const thick = Math.min(wide, high) * 2.2 * scale;
    pen.beam(see([x - far, y, deep]), see([x + far, y, deep]), { ink, thick });
  }
  const [wire, fruit] = [inkOf("wires", 0.6), inkOf("fruits", 0.8)];
  for (const [k, knots] of LINES.entries()) {
    const thick = (knots[0]?.thick ?? 0) * 2 * scale;
    pen.line(lineOf(knots, see), { ink: k < WIRES.length ? wire : fruit, thick });
  }
  for (const { at, deep, size } of BALLS) {
    const point = see([...at, deep]);
    pen.beam(point, point, { ink: fruit, thick: size * 2 * scale });
  }
}
