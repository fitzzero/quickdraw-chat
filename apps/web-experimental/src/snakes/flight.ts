// Builds the smooth 3D flight arc of the winged snake: climbs toward the viewer, banks across the window, and lands on a
// clear spot on the page or a card.
import type { Ground } from "./ground";
import { CARD_Z, STEP, type WayPoint, clamp, distToBox, insideRim } from "./ways";

type V3 = readonly [number, number, number];
export const EYE = 1400;

export interface FlightAsk {
  readonly from: WayPoint;
  readonly dx: number;
  readonly dy: number;
  readonly scroll: number;
  readonly viewHigh: number;
  readonly berth: number;
  readonly bodyLen?: number;
  readonly shortRoll?: boolean;
  readonly verticalLift?: boolean;
  readonly flyBy: boolean;
  readonly lean: number;
  readonly rnd: () => number;
}

function rollAndLift(ask: FlightAsk): readonly [halfRoll: number, liftStep: number, liftZ: number] {
  const halfRoll = ask.shortRoll === true ? 16 : Math.round(((ask.bodyLen ?? 150) + 18) * 0.5);
  const vertical = ask.verticalLift === true;
  return [halfRoll, vertical ? 4 : 22, vertical ? 28 : 18];
}
function pickLandingCell(G: Ground, ask: FlightAsk): number {
  const { scroll, viewHigh: H, flyBy, rnd } = ask;
  const W = G.wide;
  const wantCard = rnd() < 0.5;
  const lo = flyBy ? 72 : Math.max(144, scroll + H * 0.14);
  const hi = flyBy ? G.high - 90 : Math.min(G.high - 90, scroll + H * 0.86);
  const midY = flyBy ? scroll + H * (rnd() < 0.5 ? 1.25 : -0.25) : scroll + H * 0.5;
  const targetX = W * (0.18 + 0.64 * rnd());
  const cardClear = Math.max(ask.berth + 0.5, G.r + (ask.shortRoll === true ? 8 : 11));
  const floorClear = Math.max(ask.berth, G.r + 5);
  const first = G.pick(
    rnd,
    [targetX, midY],
    [lo, hi],
    wantCard,
    wantCard ? cardClear : floorClear,
    [0, W],
    null,
  );
  if (first >= 0) return first;
  return G.pick(
    rnd,
    [targetX, midY],
    [lo, hi],
    !wantCard,
    wantCard ? floorClear : cardClear,
    [0, W],
    null,
  );
}

function buildFlightKnots(
  ask: FlightAsk,
  W: number,
  up: number,
  landing: readonly [lx: number, ly: number, floorZ: number],
  dir: readonly [ux: number, uy: number],
  midApproach: V3,
): readonly V3[] {
  const { from, dx, dy, scroll, viewHigh: H, lean } = ask;
  const [lx, ly, floorZ] = landing;
  const [ux, uy] = dir;
  const [halfRoll, liftStep, liftZ] = rollAndLift(ask);
  const side = from.x < W / 2 ? 1 : -1;
  const z0 = from.on >= 0 ? CARD_Z * from.m : from.h;
  const seenAt = (sx: number, sy: number, z: number): V3 => {
    const scale = (EYE - z) / EYE;
    const oy = scroll + H / 2;
    return [W / 2 + (sx * W - W / 2) * scale, oy + (sy * H - H / 2) * scale, z];
  };
  return [
    [from.x, from.y, z0],
    [from.x + dx * liftStep, from.y + dy * liftStep, z0 + liftZ],
    [
      from.x + dx * 96 + side * 28 * lean,
      Math.max(150, from.y + dy * 88 - 36 * lean),
      z0 + 96 * up,
    ],
    seenAt(0.5 + side * 0.24, 0.28, 280 * up),
    seenAt(0.5 + side * 0.38, 0.5, 460 * up),
    seenAt(0.5 + side * 0.08, 0.76, 540 * up),
    seenAt(0.5 - side * 0.35, 0.58, 450 * up),
    seenAt(0.5 - side * 0.28, 0.3, 320 * up),
    midApproach,
    [lx - ux * (halfRoll + 96), ly - uy * (halfRoll + 96), floorZ + 74 * up],
    [lx - ux * (halfRoll + 18), ly - uy * (halfRoll + 18), floorZ + 14],
    [lx - ux * halfRoll, ly - uy * halfRoll, floorZ],
    [lx, ly, floorZ],
    [lx + ux * halfRoll, ly + uy * halfRoll, floorZ],
  ];
}

/** Smooth 3D flight path: climbs toward the viewer, banks across the window, and lands on a clear spot. */
export function planFlight(G: Ground, ask: FlightAsk): WayPoint[] | null {
  const q = pickLandingCell(G, ask);
  if (q < 0) return null;

  const { from, scroll, viewHigh: H, berth } = ask;
  const W = G.wide;
  const lx = (((q % G.n) % G.w) + 0.5) * G.c;
  const ly = (Math.floor((q % G.n) / G.w) + 0.5) * G.c;
  const topLand = q >= G.n;
  const landCard = topLand ? (G.isle[q - G.n] ?? -1) : -1;
  if (topLand && landCard < 0) return null;

  const up = G.isPhone ? 0.62 : 1;
  const midApproach: V3 = [(W / 2 + lx) / 2, (scroll + H * 0.28 + ly) / 2, 220 * up];
  const ax = lx - midApproach[0];
  const ay = ly - midApproach[1];
  const al = Math.hypot(ax, ay) || 1;
  const floorZ = landCard >= 0 ? CARD_Z : 0;
  const [halfRoll] = rollAndLift(ask);
  const landedPts = Math.max(10, Math.ceil((halfRoll * 2) / STEP));
  const fromCard = from.on >= 0 && from.m >= 0.5 ? from.on : -1;
  const dirs: readonly (readonly [number, number])[] = [
    [ax / al, ay / al],
    [ax >= 0 ? 1 : -1, 0],
    [ax >= 0 ? -1 : 1, 0],
  ];
  for (const dir of dirs) {
    const knots = buildFlightKnots(ask, W, up, [lx, ly, floorZ], dir, midApproach);
    const pts = buildFlightPoints(G, sampleSpline3D(knots), {
      fromCard,
      landCard,
      floorZ,
      berth,
      landedPts,
      skipTakeOffCheck: ask.verticalLift === true,
    });
    if (pts !== null) return pts;
  }
  return null;
}

function mix3(u: V3, v: V3, w: number): V3 {
  return [u[0] + (v[0] - u[0]) * w, u[1] + (v[1] - u[1]) * w, u[2] + (v[2] - u[2]) * w];
}

function kd(u: V3, v: V3): number {
  return Math.max(1e-3, Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])));
}

function evalCatmullSegment(fine: V3[], a: V3, c: V3, d: V3, f: V3): void {
  const t1 = kd(a, c);
  const t2 = t1 + kd(c, d);
  const t3 = t2 + kd(d, f);
  for (let j = 0; j < 32; j += 1) {
    const t = t1 + ((t2 - t1) * j) / 32;
    const a1 = mix3(a, c, t / t1);
    const a2 = mix3(c, d, (t - t1) / (t2 - t1));
    const a3 = mix3(d, f, (t - t2) / (t3 - t2));
    const b1 = mix3(a1, a2, t / t2);
    const b2 = mix3(a2, a3, (t - t1) / (t3 - t1));
    fine.push(mix3(b1, b2, (t - t1) / (t2 - t1)));
  }
}

function sampleSpline3D(P: readonly V3[]): V3[] {
  const fine: V3[] = [];
  for (let i = 0; i < P.length - 1; i += 1) {
    const c = P[i] ?? [0, 0, 0];
    const d = P[i + 1] ?? c;
    const a: V3 = i > 0 ? (P[i - 1] ?? c) : [2 * c[0] - d[0], 2 * c[1] - d[1], 2 * c[2] - d[2]];
    const f: V3 = i < P.length - 2 ? (P[i + 2] ?? d) : [2 * d[0] - c[0], 2 * d[1] - c[1], d[2]];
    evalCatmullSegment(fine, a, c, d, f);
  }
  const last = P.at(-1);
  if (last !== undefined) fine.push(last);

  const line: V3[] = [];
  let left = STEP;
  for (let i = 1; i < fine.length; i += 1) {
    const a = fine[i - 1] ?? [0, 0, 0];
    const c = fine[i] ?? a;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    let t = left;
    while (t < d) {
      line.push(mix3(a, c, t / d));
      t += STEP;
    }
    left = t - d;
  }
  return line;
}

function isGroundPointClear(
  G: Ground,
  pt: V3,
  cardIdx: number,
  berth: number,
  checkTaken: boolean,
): boolean {
  const minTaken = G.r * 2.5 + 12;
  if (G.clear(pt[0], pt[1], cardIdx >= 0, berth) < berth) return false;
  if (checkTaken && G.nearestTaken(pt[0], pt[1], minTaken) < minTaken) return false;
  if (cardIdx >= 0) {
    const cardBox = G.cards[cardIdx];
    return cardBox !== undefined && insideRim(pt[0], pt[1], cardBox) >= G.r * 1.3;
  }
  return !G.cards.some((box) => distToBox(pt[0], pt[1], box) < G.r * 1.4);
}

function flightWayPoint(
  line: readonly V3[],
  i: number,
  landCard: number,
  floorZ: number,
  landedPts: number,
): WayPoint {
  const n = line.length;
  const c = line[i] ?? [0, 0, 0];
  const a = line[Math.max(0, i - 6)] ?? c;
  const d = line[Math.min(n - 1, i + 6)] ?? c;
  const v1x = c[0] - a[0];
  const v1y = c[1] - a[1];
  const v2x = d[0] - c[0];
  const v2y = d[1] - c[1];
  const denom = (Math.hypot(v1x, v1y) + 1) * (Math.hypot(v2x, v2y) + 1);
  const turn = (v1x * v2y - v1y * v2x) / denom;
  const nearEnd = n - 1 - i;
  const landed = nearEnd < landedPts;
  const h = landed ? Math.max(0, c[2] - floorZ) : Math.max(floorZ + 7, c[2]);
  const onGround = landed ? (landCard >= 0 ? landCard : -1) : -3;
  const approachCard = landCard >= 0 && nearEnd < landedPts + 14;
  return {
    x: c[0],
    y: c[1],
    on: onGround,
    m: approachCard ? 1 : 0,
    h: landed && h < 1.5 ? 0 : h,
    under: 0,
    bank: clamp(turn * 6, -1.1, 1.1) * Math.min(1, h / 80),
  };
}

interface FlightCheckSpec {
  readonly fromCard: number;
  readonly landCard: number;
  readonly floorZ: number;
  readonly berth: number;
  readonly landedPts: number;
  readonly skipTakeOffCheck: boolean;
}

function buildFlightPoints(
  G: Ground,
  line: readonly V3[],
  spec: FlightCheckSpec,
): WayPoint[] | null {
  const { fromCard, landCard, floorZ, berth, landedPts, skipTakeOffCheck } = spec;
  const n = line.length;
  if (n < 20) return null;
  if (!skipTakeOffCheck) {
    const takeOffZ = (fromCard >= 0 ? CARD_Z : 0) + 14;
    for (let i = 1; i < Math.min(16, n); i += 1) {
      const pt = line[i] ?? [0, 0, 0];
      if (pt[2] < takeOffZ && !isGroundPointClear(G, pt, fromCard, berth - 0.5, false)) return null;
    }
  }
  const checkStart = Math.max(0, n - landedPts);
  for (let i = checkStart; i < n; i += 1) {
    const pt = line[i] ?? [0, 0, 0];
    if (!isGroundPointClear(G, pt, landCard, berth, true)) return null;
  }
  return line.map((_, i) => flightWayPoint(line, i, landCard, floorZ, landedPts));
}
