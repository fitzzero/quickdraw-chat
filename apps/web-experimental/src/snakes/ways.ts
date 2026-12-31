// Squares become a smooth, winding way, checked to the pixel against the true width of the body, the edges of every card,
// and every other snake.
import { type HeadHeading, STEP, windCurve } from "./curve";
import type { Ground } from "./ground";
import type { BoxRect } from "./measure";

export { STEP };
export const CARD_Z = 16;

export interface WayPoint {
  readonly x: number;
  readonly y: number;
  /** Card index >= 0 when on a card, -1 on the page, -3 in the air. */
  readonly on: number;
  /** 0..1 share of card elevation. */
  readonly m: number;
  /** Height in pixels when flying in the air. */
  readonly h: number;
  /** 1 when passing under a card on the page floor. */
  readonly under: number;
  /** Roll angle in radians while banking in flight. */
  readonly bank: number;
}

export interface PlanOptions {
  readonly head: HeadHeading | null;
  readonly phase: number;
  readonly berth: number;
  readonly close?: number;
  readonly leaves?: 0 | 1 | 2;
  readonly last: WayPoint | null;
}

interface RawWay {
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly on: readonly number[];
  readonly under: readonly boolean[];
  readonly good: boolean;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const smoothStep = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

export function distToBox(x: number, y: number, b: BoxRect): number {
  return Math.hypot(Math.max(b[0] - x, x - b[2], 0), Math.max(b[1] - y, y - b[3], 0));
}

export function insideRim(x: number, y: number, b: BoxRect): number {
  return Math.min(x - b[0], b[2] - x, y - b[1], b[3] - y);
}

function resolveCardFloor(
  G: Ground,
  cd: number,
  inn: number,
  prevUp: boolean,
  near: number,
  track: readonly [readonly number[], readonly number[], readonly boolean[]],
): boolean {
  if (cd < 0) return false;
  if (cd === inn) return prevUp;
  const [X, Y, T] = track;
  const n = X.length;
  let j = near;
  while (j < n - 1 && j < near + 8 && G.cardAt(X[j] ?? 0, Y[j] ?? 0) !== cd) j += 1;
  return G.cardAt(X[j] ?? 0, Y[j] ?? 0) === cd && (T[Math.min(n - 1, j + 3)] ?? false);
}

function hasCardFloorConflict(on: readonly number[], under: readonly boolean[]): boolean {
  for (let i = 0; i < on.length; i += 1) {
    if ((on[i] ?? -1) < 0) continue;
    for (let d = -8; d <= 8; d += 1) {
      if (under[i + d] ?? false) return true;
    }
  }
  return false;
}

interface ClearanceGate {
  least: number;
  among: number;
  good: boolean;
}

function updateClearanceGate(
  gate: ClearanceGate,
  c1: number,
  stepIdx: number,
  wide: number,
  close: number,
  leaves: 0 | 1 | 2,
): void {
  if (gate.least < 0) {
    gate.among -= 1;
    if (gate.among <= 0) gate.good = false;
  } else if (c1 < gate.least && (leaves === 0 || stepIdx > 2)) {
    gate.good = false;
  }
  if (c1 >= wide) gate.least = wide - 0.3;
  else if (gate.least < 0 && c1 >= close) gate.least = close - 0.3;
}

function isPointOffPage(G: Ground, hx: number, hy: number, up: boolean): boolean {
  if (up) return false;
  return hx < G.r + 3 || hx > G.wide - G.r - 3 || hy < 60 || hy > G.high - 68;
}

function advanceNearIndex(
  near: number,
  hx: number,
  hy: number,
  X: readonly number[],
  Y: readonly number[],
): number {
  let cur = near;
  while (
    cur < X.length - 1 &&
    Math.hypot((X[cur + 1] ?? 0) - hx, (Y[cur + 1] ?? 0) - hy) <=
      Math.hypot((X[cur] ?? 0) - hx, (Y[cur] ?? 0) - hy)
  ) {
    cur += 1;
  }
  return cur;
}

interface SteerState {
  hx: number;
  hy: number;
  dir: number;
  inn: number;
  up: boolean;
  to: number;
  near: number;
  along: number;
  inside: boolean;
  readonly SX: number[];
  readonly SY: number[];
  readonly ST: boolean[];
  readonly C: number[];
  readonly gate: ClearanceGate;
}

function makeSteerState(
  G: Ground,
  track: readonly [readonly number[], readonly number[], readonly boolean[]],
  opts: PlanOptions,
): SteerState {
  const [X, Y, T] = track;
  const hx = X[0] ?? 0;
  const hy = Y[0] ?? 0;
  const lookIdx = Math.min(X.length - 1, 4);
  const dir =
    opts.head === null
      ? Math.atan2((Y[lookIdx] ?? hy) - hy, (X[lookIdx] ?? hx) - hx)
      : Math.atan2(opts.head.dy, opts.head.dx);
  const inn = G.cardAt(hx, hy);
  const up = (T[0] ?? false) && inn >= 0;
  const wide = opts.berth;
  const close = opts.close ?? wide;
  const c0 = G.clear(hx, hy, up, wide);
  const leaves = opts.leaves ?? 0;
  const strictLeast = wide - 0.3;
  const looseLeast = c0 < close - 1.5 ? -1 : Math.min(close, c0) - 0.4;
  return {
    hx,
    hy,
    dir,
    inn,
    up,
    to: 0,
    near: 0,
    along: 0,
    inside: false,
    SX: [hx],
    SY: [hy],
    ST: [up],
    C: [inn],
    gate: {
      least: leaves > 0 ? looseLeast : strictLeast,
      among: leaves === 2 ? 1e9 : c0 > 0 ? 18 : 45,
      good: leaves > 0 || c0 >= strictLeast,
    },
  };
}

function stepSteerPoint(
  G: Ground,
  st: SteerState,
  track: readonly [readonly number[], readonly number[], readonly boolean[]],
  turnR: number,
  ahead: number,
): void {
  const [X, Y] = track;
  const n = X.length;
  while (st.to < n - 1 && Math.hypot((X[st.to] ?? 0) - st.hx, (Y[st.to] ?? 0) - st.hy) < ahead) {
    st.to += 1;
  }
  let turn = Math.atan2((Y[st.to] ?? st.hy) - st.hy, (X[st.to] ?? st.hx) - st.hx) - st.dir;
  turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
  st.dir += clamp(turn, -STEP / turnR, STEP / turnR);
  st.hx += Math.cos(st.dir) * STEP;
  st.hy += Math.sin(st.dir) * STEP;
  st.near = advanceNearIndex(st.near, st.hx, st.hy, X, Y);
  const cd = G.cardAt(st.hx, st.hy);
  st.up = resolveCardFloor(G, cd, st.inn, st.up, st.near, track);
  st.inn = cd;
  st.SX.push(st.hx);
  st.SY.push(st.hy);
  st.ST.push(st.up);
  st.C.push(cd);
}

function checkSteerBounds(
  G: Ground,
  st: SteerState,
  stepIdx: number,
  wide: number,
  close: number,
  leaves: 0 | 1 | 2,
): void {
  updateClearanceGate(st.gate, G.clear(st.hx, st.hy, st.up, wide), stepIdx, wide, close, leaves);
  const cardBox = G.cards[st.inn];
  const nearRim = cardBox !== undefined && insideRim(st.hx, st.hy, cardBox) < G.r * 1.1;
  st.along = nearRim ? st.along + 1 : 0;
  const minTaken = G.r * 2.5 + 11;
  if (stepIdx > 2 && G.nearestTaken(st.hx, st.hy, minTaken) < minTaken) st.gate.good = false;
  const offPage = isPointOffPage(G, st.hx, st.hy, st.up);
  if (!offPage) st.inside = true;
  if (st.along > 5 || (offPage && stepIdx > (st.inside ? 2 : 20))) st.gate.good = false;
}

function steerWay(G: Ground, cells: readonly number[], opts: PlanOptions, free: number): RawWay {
  const swing = (G.isPhone ? 5 : 7.5) * free;
  const track = windCurve(G, cells, opts.head, swing, opts.phase);
  const [X, Y] = track;
  const n = X.length;
  if (n < 3) return { x: [], y: [], on: [], under: [], good: false };
  const turnR = (G.isPhone ? 10.5 : 14) * (0.7 + 0.3 * free);
  const ahead = turnR * (1 + 0.7 * free);
  const st = makeSteerState(G, track, opts);
  const wide = opts.berth;
  const close = opts.close ?? wide;
  const leaves = opts.leaves ?? 0;
  const maxSteps = n * 2 + 60;

  for (let i = 0; i < maxSteps; i += 1) {
    stepSteerPoint(G, st, track, turnR, ahead);
    checkSteerBounds(G, st, i, wide, close, leaves);
    const goalDist = Math.hypot((X[n - 1] ?? 0) - st.hx, (Y[n - 1] ?? 0) - st.hy);
    if (st.to >= n - 1 && goalDist < STEP * 1.5) break;
    if (i === maxSteps - 1) st.gate.good = false;
  }

  if (st.gate.least < 0) st.gate.good = false;
  const on = st.C.map((card, idx) => (card >= 0 && (st.ST[idx] ?? false) ? card : -1));
  const under = st.C.map((card, idx) => card >= 0 && !(st.ST[idx] ?? false));
  if (st.gate.good && hasCardFloorConflict(on, under)) st.gate.good = false;
  return { x: st.SX, y: st.SY, on, under, good: st.gate.good };
}

function measureSlopeRoom(
  n: number,
  i: number,
  dir: 1 | -1,
  was: (idx: number) => number,
  hid: (idx: number) => boolean,
): number {
  let room = 0;
  while (room < 60) {
    const next = i - dir * (room + 1);
    if (next < 0 || next >= n || was(next) >= 0 || hid(next)) break;
    room += 1;
  }
  return room;
}

function measureSlopeLead(
  raw: RawWay,
  box: BoxRect,
  i: number,
  dir: 1 | -1,
  room: number,
  fat: number,
): number {
  let lead = 0;
  while (lead < room) {
    const j = i - dir * (lead + 1);
    if (distToBox(raw.x[j] ?? 0, raw.y[j] ?? 0, box) >= fat + 1.5) break;
    lead += 1;
  }
  return lead;
}

function laySlopeAtTransition(
  G: Ground,
  raw: RawWay,
  on: number[],
  m: number[],
  i: number,
  dir: 1 | -1,
  was: (idx: number) => number,
  hid: (idx: number) => boolean,
): void {
  const card = was(i);
  if (card < 0 || was(i - dir) >= 0) return;
  const box = G.cards[card];
  if (box === undefined) return;
  const n = raw.x.length;
  const room = measureSlopeRoom(n, i, dir, was, hid);
  const lead = measureSlopeLead(raw, box, i, dir, room, G.r * 1.24);
  const fall = clamp(room - lead, 2, 10);
  for (let d = 1; d < lead + fall; d += 1) {
    const j = i - dir * d;
    if (j < 0 || j >= n) break;
    const v = d <= lead ? 1 : smoothStep(1 - (d - lead) / fall);
    if (v > (m[j] ?? 0)) {
      m[j] = v;
      on[j] = card;
    }
  }
}

function fillShortTopGaps(on: number[], m: number[], hasLastTop: boolean): void {
  let prevUp = hasLastTop ? -1 : -99;
  for (let i = 0; i < m.length; i += 1) {
    if (m[i] !== 1) continue;
    if (i - prevUp > 1 && i - prevUp < 11) {
      for (let j = prevUp + 1; j < i; j += 1) {
        m[j] = 1;
        on[j] = on[i] ?? -1;
      }
    }
    prevUp = i;
  }
}

function bridgeCardTops(
  on: number[],
  m: number[],
  last: WayPoint | null,
  rawOn: readonly number[],
): void {
  fillShortTopGaps(on, m, last !== null && last.on >= 0 && last.m === 1);
  if (last === null || last.on < 0 || last.m <= 0 || last.m >= 1) return;
  const limit = Math.min(9, m.length);
  for (let j = 0; j < limit && (rawOn[j] ?? -1) < 0; j += 1) {
    const drop = last.m - (j + 1) * 0.12;
    if (drop > (m[j] ?? 0)) {
      m[j] = drop;
      on[j] = last.on;
    }
  }
}

function buildWayPoints(
  raw: RawWay,
  on: readonly number[],
  m: readonly number[],
  skipFirst: boolean,
): WayPoint[] {
  const out: WayPoint[] = [];
  for (let i = skipFirst ? 1 : 0; i < raw.x.length; i += 1) {
    const mi = m[i] ?? 0;
    out.push({
      x: raw.x[i] ?? 0,
      y: raw.y[i] ?? 0,
      on: on[i] ?? -1,
      m: mi,
      h: 0,
      under: (raw.under[i] ?? false) && mi === 0 ? 1 : 0,
      bank: 0,
    });
  }
  return out;
}

/** Checks card-edge slopes and builds the final steps; rejects any path whose true body width would graze or cut a card edge. */
function layWay(G: Ground, raw: RawWay, berth: number, last: WayPoint | null): WayPoint[] | null {
  const n = raw.x.length;
  if (n < 3) return null;
  const on = [...raw.on];
  const m: number[] = on.map((o) => (o >= 0 ? 1 : 0));
  const lastTopCard = last !== null && last.m === 1 ? last.on : -1;
  const lastUnder = last !== null && last.under > 0;
  const was = (i: number): number => (i >= 0 ? (raw.on[i] ?? -1) : lastTopCard);
  const hid = (i: number): boolean => (i >= 0 ? (raw.under[i] ?? false) : lastUnder);

  for (let i = 0; i < n; i += 1) laySlopeAtTransition(G, raw, on, m, i, 1, was, hid);
  const minRev = last === null ? 0 : -1;
  for (let i = n - 1; i >= minRev; i -= 1) laySlopeAtTransition(G, raw, on, m, i, -1, was, hid);
  bridgeCardTops(on, m, last, raw.on);

  if (!verifyCardEdges(G, raw, on, m, G.r * 1.24, berth, last)) return null;
  return buildWayPoints(raw, on, m, last !== null);
}

function piercesSlab(z0: number, z: number, bodyHigh: number): boolean {
  for (let u = z0 < 0 ? 1 : 0.25; u <= 1; u += 0.25) {
    const h = z0 < 0 ? z : z0 + (z - z0) * u;
    if (h < CARD_Z - 0.5 && h + bodyHigh > 10.4) return true;
  }
  return false;
}

function checkPointCards(
  G: Ground,
  raw: RawWay,
  i: number,
  oi: number,
  z0: number,
  z: number,
  fat: number,
): "ok" | "rim" | "bad" {
  const x = raw.x[i] ?? 0;
  const y = raw.y[i] ?? 0;
  const n = raw.x.length;
  const bodyHigh = G.r * 2;
  let touchesRim = false;
  for (const [cardIdx, box] of G.cards.entries()) {
    if (distToBox(x, y, box) >= fat - 0.3) continue;
    if (piercesSlab(z0, z, bodyHigh)) return "bad";
    if (insideRim(x, y, box) >= fat - 0.3) continue;
    touchesRim = true;
    if (oi !== cardIdx && !(raw.under[i] ?? false)) {
      const entersSoon =
        (raw.under[Math.min(n - 1, i + 4)] ?? false) || (raw.under[Math.max(0, i - 4)] ?? false);
      if (!entersSoon) return "bad";
    }
  }
  return touchesRim ? "rim" : "ok";
}

function initialVerifyElevation(last: WayPoint | null): number {
  if (last === null) return -1;
  return last.on >= 0 ? CARD_Z * last.m : last.h;
}

function isStepSlopeValid(
  G: Ground,
  x: number,
  y: number,
  mi: number,
  z0: number,
  z: number,
  berth: number,
): boolean {
  if (z0 >= 0 && Math.abs(z - z0) > CARD_Z * 0.55 + 1) return false;
  if (mi > 0 && mi < 1) return G.clear(x, y, false, berth - 0.3) >= berth - 0.3;
  return true;
}

function verifyCardEdges(
  G: Ground,
  raw: RawWay,
  on: readonly number[],
  m: readonly number[],
  fat: number,
  berth: number,
  last: WayPoint | null,
): boolean {
  let z0 = initialVerifyElevation(last);
  let rimStreak = 0;

  for (let i = last === null ? 0 : 1; i < raw.x.length; i += 1) {
    const oi = on[i] ?? -1;
    const mi = m[i] ?? 0;
    const z = oi >= 0 ? CARD_Z * mi : 0;
    if (!isStepSlopeValid(G, raw.x[i] ?? 0, raw.y[i] ?? 0, mi, z0, z, berth)) return false;

    const cardCheck = checkPointCards(G, raw, i, oi, z0, z, fat);
    if (cardCheck === "bad") return false;
    rimStreak = cardCheck === "rim" ? rimStreak + 1 : 0;
    if (rimStreak > 7) return false;
    z0 = z;
  }
  return true;
}

export function planWay(G: Ground, cells: readonly number[], opts: PlanOptions): WayPoint[] | null {
  for (const free of [1, 0.5, 0] as const) {
    const raw = steerWay(G, cells, opts, free);
    if (!raw.good) continue;
    const laid = layWay(G, raw, opts.berth, opts.last);
    if (laid !== null) return laid;
  }
  return null;
}
