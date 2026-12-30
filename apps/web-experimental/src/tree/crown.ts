// The leaves of the real tree: some 400, which stand in space, and are drawn from the back to the front (body.ts).
import type { Pencil, Point, SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import { type Dyed, seen } from "./colors";
import { CLUMPS, type Clump } from "./figure";
import { BEHIND, LEAVES } from "./leaves";
import { EYE, LIGHT, MIDDLE_X, MIDDLE_Y, type Pose, type Three, breathAt, scaleIn } from "./plain";

// --- made once

interface Leaf {
  /** The number of its first point. Three more follow: one side, its tip, and the other side. */
  readonly from: number;
  /** Which way its front looks. */
  readonly face: Three;
  /** From 0 to 1: so much brighter than others it is by chance, and so close to where the crown shines from. */
  readonly chance: number;
  readonly heart: number;
  /** It stands at the back of the crown. */
  readonly isBack: boolean;
}
const leaves: Leaf[] = [];
/** Three numbers for each point, from the middle of the tree. */
const places: number[] = [];
function put(x: number, y: number, z: number): number {
  places.push(x - MIDDLE_X, y - MIDDLE_Y, z);
  return places.length / 3 - 1;
}
/** Always the same numbers, so it's the same tree each time. */
let seed = 5;
const chance = (): number => {
  seed = (seed * 16_807) % 2_147_483_647;
  return seed / 2_147_483_647;
};
const unit = (x: number, y: number, z: number): Three => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
/** Half of its length and of its width, and so far its sides are bent up. */
const [HALF_LONG, HALF_WIDE, BENT] = [7.6, 4.6, 1.1];
/** It looks out of the crown where it stands, and lies there like a roof tile. */
function grow(clump: Clump, [x, y]: Point, way: number, size: number, isBack: boolean): void {
  const [[cx, cy], [wide, high, round]] = [clump.at, clump.size];
  const [across, down] = [(x - cx) / wide, (y - cy) / high];
  const out = Math.sqrt(1 - Math.min(1, across ** 2 + down ** 2)) * round;
  const z = clump.deep + (isBack ? -out * 0.7 - 3 : out + chance() * 3);
  const face = unit(
    across * 0.75 + chance() * 0.5 - 0.25,
    down * 0.75 + chance() * 0.5 - 0.25,
    0.75,
  );
  // Along the leaf, and from there to its side, both on its own plane
  const [a, b] = [Math.cos(way), Math.sin(way)];
  const steep = a * face[0] + b * face[1];
  const along = unit(a - face[0] * steep, b - face[1] * steep, -face[2] * steep);
  const aside: Three = [
    face[1] * along[2] - face[2] * along[1],
    face[2] * along[0] - face[0] * along[2],
    face[0] * along[1] - face[1] * along[0],
  ];
  const at = (far: number, beside: number, up: number): number => {
    const on = (k: 0 | 1 | 2): number =>
      (along[k] * far * HALF_LONG + aside[k] * beside * HALF_WIDE) * size + face[k] * up;
    return put(x + on(0), y + on(1), z + on(2));
  };
  const from = at(-1, 0, 0);
  at(0, 1, BENT);
  at(1, 0, 0);
  at(0, -1, BENT);
  const heart = 1 / (1 + ((x - 116) / 46) ** 2 + ((y - 92) / 46) ** 2);
  leaves.push({ from, face, chance: chance(), heart, isBack });
}
/** First come those at the back. */
for (const [all, isBack] of [
  [BEHIND, true],
  [LEAVES, false],
] as const) {
  for (const [k, clump] of CLUMPS.entries()) {
    const numbers = all[k] ?? [];
    for (let n = 0; n < numbers.length; n += 4) {
      const [x = 0, y = 0, steps = 0, percent = 100] = numbers.slice(n, n + 4);
      grow(clump, [x, y], (steps / 12) * Math.PI, percent / 100, isBack);
    }
  }
}
const BODY = Float32Array.from(places);
/** Where one sees each point right now, and how near it is. */
const SEEN = new Float32Array(BODY.length);
/** How near each leaf is, and all of them from the back to the front. */
const NEAR = new Float32Array(leaves.length);
const ORDER = Uint16Array.from(leaves, (_, k) => k);
const BACKS = leaves.filter(({ isBack }) => isBack).length;

// --- one picture

/** Turns all of them, and brings them into a room of this size. */
function turnIn(room: SketchRoom, { turn, over, time }: Pose): void {
  const [ca, sa, cb, sb] = [Math.cos(turn), Math.sin(turn), Math.cos(over), Math.sin(over)];
  const [left, top, scale] = [room.wide / 2, room.high / 2, scaleIn(room) * breathAt(time)];
  for (let k = 0; k < BODY.length; k += 3) {
    const [x, y, z] = [BODY[k] ?? 0, BODY[k + 1] ?? 0, BODY[k + 2] ?? 0];
    const back = z * ca - x * sa;
    const near = back * cb + y * sb;
    const by = (scale * EYE) / (EYE - near);
    SEEN[k] = left + (x * ca + z * sa) * by;
    SEEN[k + 1] = top + (y * cb - back * sb) * by;
    SEEN[k + 2] = near;
  }
}
/** From one picture to the next, hardly any leaf changes its place. So each only goes back as far as it has to. */
function sort(first: number, last: number): void {
  for (let k = first; k < last; k += 1) {
    const own = ORDER[k] ?? 0;
    const from = (leaves[own]?.from ?? 0) * 3;
    const near = (SEEN[from + 2] ?? 0) + (SEEN[from + 8] ?? 0);
    NEAR[own] = near;
    let to = k;
    for (; to > first && (NEAR[ORDER[to - 1] ?? 0] ?? 0) > near; to -= 1) {
      ORDER[to] = ORDER[to - 1] ?? 0;
    }
    ORDER[to] = own;
  }
}

/** A place on the page that is written anew all the time, so that no picture makes thousands of them. */
type Spot = [x: number, y: number];
const four = (): readonly [Spot, Spot, Spot, Spot] => [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];
/** Four points on each side of a leaf, from its tail to its tip. They're the same ones for all leaves. */
const [UPPER, LOWER] = [four(), four()];
/**
 * How wide a leaf is at each of them. quickdraw-ui, to go with a later version: a sheet that ends in one point is only half
 * as strong there, so a leaf has a tip that is a bit blunt.
 */
const WIDE = [0.06, 0.86, 0.88, 0.06] as const;
/** Finds its outline, out of its four points on the page. */
function outline(from: number): void {
  const at = from * 3;
  for (const way of [0, 1] as const) {
    const [tail, one] = [SEEN[at + way] ?? 0, SEEN[at + 3 + way] ?? 0];
    const [tip, other] = [SEEN[at + 6 + way] ?? 0, SEEN[at + 9 + way] ?? 0];
    const [middle, half] = [(one + other) / 2, (one - other) / 2];
    const line = [tail, middle + (tail - middle) * 0.42, middle + (tip - middle) * 0.34, tip];
    for (const k of [0, 1, 2, 3] as const) {
      UPPER[k][way] = (line[k] ?? 0) + half * WIDE[k];
      LOWER[k][way] = (line[k] ?? 0) - half * WIDE[k];
    }
  }
}

/** So much light falls on something that looks this way: 1 is most of it, and in the shade it's less than 0. */
function litIn({ turn, over }: Pose): (face: Three) => number {
  const [ca, sa, cb, sb] = [Math.cos(turn), Math.sin(turn), Math.cos(over), Math.sin(over)];
  return ([x, y, z]) => {
    const [across, back] = [x * ca + z * sa, z * ca - x * sa];
    return across * LIGHT[0] + (y * cb - back * sb) * LIGHT[1] + (back * cb + y * sb) * LIGHT[2];
  };
}
/** At night the crown shines from its middle, and by day the sun does. */
const NIGHT = { all: -0.12, heart: 0.62, chance: 0.3, lit: 0.5 } as const;
const DAY = { all: 0.14, heart: 0, chance: 0.34, lit: 0.62 } as const;

/** Both halves of the crown. What is drawn between them stands in the middle of it, such as the branches. */
interface Crown {
  readonly back: () => void;
  readonly front: () => void;
}
interface Moment {
  readonly pose: Pose;
  /** How much one sees of it, from 0 to 1. */
  readonly much: number;
  /** All leaves keep their order. Two looks can only glide into each other when they do. */
  readonly isHeld: boolean;
}
export function crownIn(pen: Pencil, room: SketchRoom, dye: Dyed, moment: Moment): Crown {
  const { pose, much, isHeld } = moment;
  turnIn(room, pose);
  if (!isHeld) {
    sort(0, BACKS);
    sort(BACKS, leaves.length);
  }
  const [how, litOn] = [dye.shines ? NIGHT : DAY, litIn(pose)];
  const from = (first: number, last: number) => (): void => {
    for (let k = first; k < last; k += 1) {
      const leaf = leaves[ORDER[k] ?? 0];
      if (leaf === undefined) continue;
      const wind = 0.03 * Math.sin(pose.time * 1.7 + leaf.chance * 9);
      const own = how.heart * leaf.heart + how.chance * leaf.chance;
      const light = how.all + own + how.lit * (litOn(leaf.face) + wind) - (leaf.isBack ? 0.3 : 0);
      outline(leaf.from);
      pen.sheet(UPPER, LOWER, {
        ink: seen(dye.leaves(light + 0.18), much),
        until: seen(dye.leaves(light - 0.18), much),
      });
    }
  };
  return { back: from(0, BACKS), front: from(BACKS, leaves.length) };
}
