// The body of a snake: its 28 joints sampled in 3D arc-length, smoothed and bounded, plus its word-clearance and
// neighbor-distance checks.
import type { Ground } from "./ground";
import type { GroundLayout } from "./measure";
import { STEP, type WayPoint, clamp } from "./ways";

export const JOINTS = 28;

export interface Joint {
  x: number;
  y: number;
  z: number;
  on: number;
  m: number;
  under: number;
  bank: number;
}

export interface Snake {
  readonly id: number;
  wings: boolean;
  way: WayPoint[];
  gone: number;
  s: number;
  v: number;
  goal: number;
  len: number;
  rest: number;
  mode: "crawl" | "rest" | "fly";
  flap: number;
  open: number;
  air: number;
  tongue: number;
  up: number;
  steep: number;
  home: number;
  flown: boolean;
  tired: number;
  seed: number;
  phase: number;
  scared: number;
  hurry: number;
  later: number;
  tries: number;
  astray: boolean;
  asked: boolean;
  still: boolean;
  box: [number, number, number, number];
  readonly joints: Joint[];
}

export function berthOf(r: number, k: Snake): number {
  return r * 1.24 + 1.5 + (k.wings ? 4 : 0);
}

export function createSnake(
  id: number,
  count: number,
  layout: GroundLayout,
  rnd: () => number,
): Snake {
  return {
    id,
    wings: id === 1,
    way: [],
    gone: 0,
    s: 0,
    v: 0,
    goal: 0,
    len: (layout.isPhone ? 102 : 152) * (0.86 + rnd() * 0.36),
    rest: 24 + rnd() * 38,
    mode: "rest",
    flap: 0,
    open: 0,
    air: 0,
    tongue: 0,
    up: 1,
    steep: 1,
    home: 160 + ((id + 0.45) / count) * Math.max(200, layout.high - 280),
    flown: false,
    tired: 0,
    seed: rnd() * 100,
    phase: rnd() * 6.28,
    scared: 0,
    hurry: 0,
    later: 0,
    tries: 0,
    astray: false,
    asked: false,
    still: true,
    box: [0, 0, 0, 0],
    joints: Array.from({ length: JOINTS }, () => ({
      x: 0,
      y: 0,
      z: 0,
      on: -1,
      m: 0,
      under: 0,
      bank: 0,
    })),
  };
}

function pointHitsWord(G: Ground | null, r: number, k: Snake, p: WayPoint): boolean {
  if (G === null || p.on < -1 || (p.under > 0 && p.on < 0)) return false;
  const wide = berthOf(r, k) - 1;
  const top = p.on >= 0 && (G.isle[G.at(p.x, p.y, false)] ?? -1) >= 0;
  return G.clear(p.x, p.y, top, wide) < wide;
}

export function snakeOverWord(G: Ground | null, r: number, k: Snake): boolean {
  const head = Math.min(k.way.length, Math.ceil(k.s / STEP) - k.gone + 3);
  const tail = Math.max(0, Math.floor((k.s - k.len) / STEP) - k.gone);
  for (let i = tail; i < head; i += 1) {
    const pt = k.way[i];
    if (pt !== undefined && pointHitsWord(G, r, k, pt)) return true;
  }
  return false;
}

function isSlopeAt(way: readonly WayPoint[], idx: number): boolean {
  const m = way[idx - 1]?.m ?? 0;
  return m > 0 && m < 1;
}

function trimFlyingWay(G: Ground, r: number, k: Snake, minHead: number): number {
  let idx = k.way.length;
  while (idx > minHead && (k.way[idx - 1]?.on ?? -1) !== -3) idx -= 1;
  k.way.length = Math.min(k.way.length, idx + 12);
  const end = k.way.at(-1);
  const wide = berthOf(r, k) - 1;
  k.astray =
    end !== undefined && k.way.slice(-14).some((p) => G.clear(p.x, p.y, end.on >= 0, wide) < wide);
  return Math.min(k.way.length, idx + 3);
}

export function trimSnakeAfterLook(G: Ground, r: number, k: Snake): void {
  k.asked = false;
  const baseHead = Math.max(1, Math.ceil(k.s / STEP) - k.gone + 2);
  const head = k.mode === "fly" ? trimFlyingWay(G, r, k, baseHead) : baseHead;
  for (let i = head + 1; i < k.way.length; i += 1) {
    const pt = k.way[i];
    if (pt === undefined || !pointHitsWord(G, r, k, pt)) continue;
    let cut = Math.max(head, i - 8);
    while (cut > head && isSlopeAt(k.way, cut)) cut -= 1;
    while (cut < k.way.length && isSlopeAt(k.way, cut)) cut += 1;
    k.way.length = cut;
    break;
  }
  if (k.mode !== "fly" && snakeOverWord(G, r, k)) {
    k.hurry = 3.5;
    k.rest = 0;
  }
}

function wayPointZ(p: WayPoint): number {
  if (p.on === -3) return p.h;
  return p.on >= 0 ? 16 * p.m : 0;
}

function jointElevation(j: Joint): number {
  if (j.on === -3) return j.z;
  return j.on >= 0 ? 16 * j.m : 0;
}

function crowdsOneOther(k: Snake, other: Snake, nextS: number, minCenter: number): boolean {
  for (let sample = 0; sample <= 8; sample += 1) {
    const offset = (sample / 8) * k.len;
    const nextIdx = clamp(Math.round((nextS - offset) / STEP) - k.gone, 0, k.way.length - 1);
    const curIdx = clamp(Math.round((k.s - offset) / STEP) - k.gone, 0, k.way.length - 1);
    const pt = k.way[nextIdx];
    const curPt = k.way[curIdx];
    if (pt === undefined || curPt === undefined) continue;
    const pz = wayPointZ(pt);
    const cz = wayPointZ(curPt);
    for (const j of other.joints) {
      const jz = jointElevation(j);
      if (Math.abs(pz - jz) >= 15) continue;
      const dNext = Math.hypot(pt.x - j.x, pt.y - j.y, pz - jz);
      if (dNext < minCenter && dNext < Math.hypot(curPt.x - j.x, curPt.y - j.y, cz - jz) - 1e-3) {
        return true;
      }
    }
  }
  return false;
}

/** Prevents a moving snake from ever stepping within 6.5 px edge-to-edge of another snake. */
export function wouldCrowdOthers(
  list: readonly Snake[],
  r: number,
  k: Snake,
  nextS: number,
): boolean {
  const minCenter = r * 2.48 + 8.2;
  for (const other of list) {
    if (other !== k && crowdsOneOther(k, other, nextS, minCenter)) return true;
  }
  return false;
}

/** True when a candidate flight's descent or landing strip passes too close to any other snake. */
export function isFlightClearOfOthers(
  flight: readonly WayPoint[],
  list: readonly Snake[],
  r: number,
  self: Snake,
): boolean {
  const minCenter = r * 2.5 + 11;
  const fromIdx = Math.floor(flight.length * 0.35);
  for (const other of list) {
    if (other === self) continue;
    for (let i = fromIdx; i < flight.length; i += 1) {
      const pt = flight[i];
      if (pt === undefined) continue;
      const pz = wayPointZ(pt);
      if (pz >= 32) continue;
      for (const j of other.joints) {
        if (Math.abs(pz - jointElevation(j)) >= 15) continue;
        if (Math.hypot(pt.x - j.x, pt.y - j.y) < minCenter) return false;
      }
    }
  }
  return true;
}

/** True when another snake now occupies the landing runway of an airborne snake. */
export function isLandingBlocked(list: readonly Snake[], r: number, k: Snake): boolean {
  const minCenter = r * 2.5 + 11;
  const landing = k.way.slice(-72);
  for (const other of list) {
    if (other === k) continue;
    for (const pt of landing) {
      const pz = wayPointZ(pt);
      if (pz >= 32) continue;
      for (const j of other.joints) {
        if (Math.abs(pz - jointElevation(j)) >= 15) continue;
        if (Math.hypot(pt.x - j.x, pt.y - j.y) < minCenter) return true;
      }
    }
  }
  return false;
}

function sampleWayAt(way: readonly WayPoint[], q: number, out: Joint): void {
  const a = clamp(Math.floor(q), 0, way.length - 1);
  const b = Math.min(way.length - 1, a + 1);
  const f = q - a;
  const A = way[a];
  const B = way[b] ?? A;
  if (A === undefined || B === undefined) return;
  out.x = A.x * (1 - f) + B.x * f;
  out.y = A.y * (1 - f) + B.y * f;
  out.under = A.under > 0 && B.under > 0 ? 1 : 0;
  out.bank = A.bank * (1 - f) + B.bank * f;
  if (A.on === -3 || B.on === -3) {
    const zA = wayPointZ(A);
    const zB = wayPointZ(B);
    const z = zA * (1 - f) + zB * f;
    const card = A.on >= 0 ? A.on : B.on;
    if (card >= 0 && z <= 16.4) {
      out.on = card;
      out.m = 1;
      out.z = 0;
    } else {
      out.on = z > 2 ? -3 : -1;
      out.m = 0;
      out.z = z > 2 ? z : 0;
    }
    return;
  }
  out.m = A.m * (1 - f) + B.m * f;
  out.on = A.m >= B.m ? A.on : B.on;
  out.z = A.h * (1 - f) + B.h * f;
}

function lerpJoint(dst: Joint | undefined, a: Joint, b: Joint, f: number): void {
  if (dst === undefined) return;
  dst.x = a.x + (b.x - a.x) * f;
  dst.y = a.y + (b.y - a.y) * f;
  dst.under = a.under > 0 && b.under > 0 ? 1 : 0;
  dst.bank = a.bank + (b.bank - a.bank) * f;
  if (a.on === -3 || b.on === -3) {
    const zA = jointElevation(a);
    const zB = jointElevation(b);
    const z = zA + (zB - zA) * f;
    const card = a.on >= 0 ? a.on : b.on;
    if (card >= 0 && z <= 16.4) {
      dst.on = card;
      dst.m = 1;
      dst.z = 0;
    } else {
      dst.on = z > 2 ? -3 : -1;
      dst.m = 0;
      dst.z = z > 2 ? z : 0;
    }
    return;
  }
  dst.z = a.z + (b.z - a.z) * f;
  dst.m = a.m + (b.m - a.m) * f;
  dst.on = f < 0.5 ? a.on : b.on;
}

function fillRemainingJoints(joints: readonly Joint[], fromIdx: number, src: Joint): void {
  for (let j = fromIdx; j < JOINTS; j += 1) {
    const dst = joints[j];
    if (dst !== undefined) Object.assign(dst, src);
  }
}

function relaxJointsPass(joints: readonly Joint[]): void {
  let px = joints[0]?.x ?? 0;
  let py = joints[0]?.y ?? 0;
  let pz = joints[0]?.z ?? 0;
  for (let i = 1; i < JOINTS - 1; i += 1) {
    const cur = joints[i];
    const nxt = joints[i + 1];
    if (cur === undefined || nxt === undefined) continue;
    const cx = cur.x;
    const cy = cur.y;
    const cz = cur.z;
    cur.x = (px + 2 * cx + nxt.x) / 4;
    cur.y = (py + 2 * cy + nxt.y) / 4;
    cur.z = (pz + 2 * cz + nxt.z) / 4;
    px = cx;
    py = cy;
    pz = cz;
  }
}

function boundSnakeJoints(k: Snake): void {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (let i = 0; i < JOINTS; i += 1) {
    const cur = k.joints[i];
    if (cur === undefined) continue;
    if (i < 6 && k.up > 0 && cur.z < 2) {
      const t = 1 - i / 6;
      cur.z += t * t * 2.6 * k.up;
    }
    if (cur.x < x0) x0 = cur.x;
    if (cur.x > x1) x1 = cur.x;
    if (cur.y < y0) y0 = cur.y;
    if (cur.y > y1) y1 = cur.y;
  }
  const pad = k.wings || k.open > 0 ? 96 : 24;
  k.box = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
}

function sampleOneSnake(k: Snake, tempP: Joint, tempQ: Joint): void {
  if (k.way.length === 0) return;
  const gap = k.len / (JOINTS - 1);
  let q = clamp(k.s / STEP - k.gone, 0, Math.max(0, k.way.length - 1.001));
  sampleWayAt(k.way, q, tempP);
  let j = 0;
  let want = 0;
  let done = 0;
  while (j < JOINTS) {
    const next = q > 1e-6 ? Math.max(0, Math.ceil(q) - 1) : -1;
    if (next < 0) {
      fillRemainingJoints(k.joints, j, tempP);
      break;
    }
    sampleWayAt(k.way, next, tempQ);
    const d = Math.hypot(tempQ.x - tempP.x, tempQ.y - tempP.y, tempQ.z - tempP.z) || 1e-4;
    while (j < JOINTS && want <= done + d) {
      lerpJoint(k.joints[j], tempP, tempQ, (want - done) / d);
      j += 1;
      want += gap;
    }
    done += d;
    Object.assign(tempP, tempQ);
    q = next;
  }
  const j0 = k.joints[0];
  const j1 = k.joints[1];
  if (j0 !== undefined && j1 !== undefined) {
    const slope = Math.hypot(j1.x - j0.x, j1.y - j0.y) / Math.max(1e-3, gap);
    k.steep = slope > 0 && slope < 1 ? Math.max(0.25, slope) : 1;
  }
  relaxJointsPass(k.joints);
  relaxJointsPass(k.joints);
  boundSnakeJoints(k);
}

/** Recomputes all 28 joints along each snake's path in 3D arc-length. */
export function updateAllJoints(list: readonly Snake[]): void {
  const tempP: Joint = { x: 0, y: 0, z: 0, on: -1, m: 0, under: 0, bank: 0 };
  const tempQ: Joint = { x: 0, y: 0, z: 0, on: -1, m: 0, under: 0, bank: 0 };
  for (const k of list) {
    sampleOneSnake(k, tempP, tempQ);
  }
}
