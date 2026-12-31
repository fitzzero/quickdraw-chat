// Path-request and flight-launch helpers for `SnakeWorld`: initial placement, neighbor reservation, A* goal selection,
// and off-screen relocation before flight.
import { type Snake, berthOf, isFlightClearOfOthers } from "./body";
import { planFlight } from "./flight";
import type { Ground, ShySpot, TakenSpot } from "./ground";
import type { GroundLayout } from "./measure";
import { STEP, type WayPoint, clamp, planWay } from "./ways";

export interface SearchJob {
  readonly of: Snake;
  readonly run: Generator<undefined, number[] | null>;
  readonly done: (cells: number[] | null) => void;
}

export interface PlannerContext {
  readonly ground: Ground;
  readonly list: readonly Snake[];
  readonly r: number;
  readonly time: number;
  readonly eager: boolean;
  readonly rnd: () => number;
}

export function endOfSnake(k: Snake): number {
  return (k.gone + k.way.length - 1) * STEP;
}

export function canSnakeTakeOff(k: Snake): boolean {
  if (k.way.length < 2) return false;
  const head = clamp(Math.round(k.s / STEP) - k.gone, 0, k.way.length - 1);
  const a = Math.max(0, head - 1);
  const b = Math.min(k.way.length, head + 2);
  for (let i = a; i < b; i += 1) {
    const p = k.way[i];
    if (p === undefined || p.under > 0 || (p.on >= 0 && p.m < 0.9)) return false;
  }
  return b > a;
}

export function isSnakeOutOfView(k: Snake, scroll: number, viewHigh: number): boolean {
  const margin = k.wings ? 84 : 20;
  return k.box[1] + k.box[3] - margin < scroll || k.box[1] + margin > scroll + viewHigh;
}

export function reserveOtherSnakes(G: Ground, list: readonly Snake[], except: Snake | null): void {
  const spots: TakenSpot[] = [];
  for (const k of list) {
    if (k === except) continue;
    const tail = Math.max(0, Math.floor((k.s - k.len) / STEP) - k.gone - 2);
    for (let i = tail; i < k.way.length; i += 2) {
      const p = k.way[i];
      if (p === undefined || p.on === -3) continue;
      spots.push({ x: p.x, y: p.y, under: p.under > 0 });
    }
  }
  G.taken(spots);
}

function pickSnakeEnds(
  G: Ground,
  r: number,
  rnd: () => number,
  k: Snake,
  wantTop: boolean,
  band: readonly [number, number] | null,
): readonly [number, number] | null {
  const bandA: readonly [number, number] = band ?? [
    Math.max(70, k.home - 280),
    Math.min(G.high - 90, k.home + 280),
  ];
  const aPrimary = G.pick(rnd, [G.wide * rnd(), k.home], bandA, wantTop, r + 5, [0, G.wide], null);
  const a =
    aPrimary >= 0
      ? aPrimary
      : G.pick(rnd, [G.wide * rnd(), k.home], bandA, !wantTop, r + 5, [0, G.wide], null);
  if (a < 0) return null;
  const ax = (((a % G.n) % G.w) + 0.5) * G.c;
  const ay = (Math.floor((a % G.n) / G.w) + 0.5) * G.c;
  const bandB: readonly [number, number] = band ?? [
    Math.max(70, k.home - 320),
    Math.min(G.high - 90, k.home + 320),
  ];
  const distRange: readonly [number, number] = [k.len + 28, k.len + 320];
  const bPrimary = G.pick(rnd, [ax, ay], bandB, wantTop, r + 3, distRange, null);
  const b =
    bPrimary >= 0 ? bPrimary : G.pick(rnd, [ax, ay], bandB, !wantTop, r + 3, distRange, null);
  return b < 0 ? null : [a, b];
}

function lieSnakeAlong(
  G: Ground,
  r: number,
  rnd: () => number,
  k: Snake,
  cells: number[] | null,
  hiddenView: readonly [number, number] | null,
): boolean {
  if (cells === null || cells.length * G.c <= k.len + 24) return false;
  const way = planWay(G, cells, {
    head: null,
    phase: k.phase,
    berth: berthOf(r, k),
    last: null,
  });
  if (way === null) return false;
  if (
    hiddenView !== null &&
    way.some((pt) => pt.y > hiddenView[0] - 60 && pt.y < hiddenView[1] + 60)
  ) {
    return false;
  }
  k.way = way;
  k.gone = 0;
  k.s = Math.max(k.len + 6, (way.length - 1) * STEP * (0.75 + 0.25 * rnd()));
  k.hurry = 0;
  return true;
}

export function placeInitialSnake(
  G: Ground,
  r: number,
  rnd: () => number,
  k: Snake,
  layout: GroundLayout,
): void {
  const fullBand: readonly [number, number] = [70, Math.max(160, layout.high - 90)];
  for (let attempt = 0; attempt < 32 && k.way.length === 0; attempt += 1) {
    const wantTop = k.wings ? attempt % 2 === 0 : attempt < 8 ? k.id % 2 === 0 : attempt % 2 === 1;
    const band = attempt < 16 ? null : fullBand;
    const ends = pickSnakeEnds(G, r, rnd, k, wantTop, band);
    if (ends === null) continue;
    const gen = G.search({
      start: ends[0],
      goal: ends[1],
      need: r + 7,
      seed: k.seed + attempt,
      shy: null,
      y0: 60,
      y1: layout.high - 68,
      avoidUnder: k.wings && attempt < 24,
    });
    let res = gen.next();
    while (res.done !== true) res = gen.next();
    if (!lieSnakeAlong(G, r, rnd, k, res.value, null)) continue;
    if (k.wings && attempt < 24 && !canSnakeTakeOff(k)) {
      k.way = [];
    }
  }
}

export function startSnakeFlight(
  ctx: PlannerContext,
  k: Snake,
  scroll: number,
  viewHigh: number,
  flyBy: boolean,
  firstLean: number,
): boolean {
  const end = k.way.at(-1);
  if (end === undefined) return false;
  const back = k.way[Math.max(0, k.way.length - 5)] ?? end;
  const l = Math.hypot(end.x - back.x, end.y - back.y) || 1;
  const dx = (end.x - back.x) / l;
  const dy = (end.y - back.y) / l;
  reserveOtherSnakes(ctx.ground, ctx.list, k);
  for (let t = 0; t < 12; t += 1) {
    const flight = planFlight(ctx.ground, {
      from: end,
      dx,
      dy,
      scroll,
      viewHigh,
      berth: berthOf(ctx.r, k),
      bodyLen: k.len,
      shortRoll: t > 4,
      verticalLift: t > 0,
      flyBy: flyBy || t > 8,
      lean: t === 0 ? firstLean : ctx.rnd() * 1.6 - 0.6,
      rnd: ctx.rnd,
    });
    if (flight !== null && isFlightClearOfOthers(flight, ctx.list, ctx.r, k)) {
      k.way.push(...flight);
      k.mode = "fly";
      k.flown = false;
      k.home = scroll + viewHigh * 0.5;
      return true;
    }
  }
  return false;
}

function pickNextGoal(
  ctx: PlannerContext,
  k: Snake,
  end: WayPoint,
  dir: readonly [number, number],
  pressed: boolean,
  dive: boolean,
  mood: number,
  shy: ShySpot | null,
  viewBand: readonly [number, number],
): number {
  const G = ctx.ground;
  const top = end.on >= 0 && end.m > 0.5;
  if (pressed) {
    const quick = G.pick(
      ctx.rnd,
      [end.x, end.y],
      [end.y - 220, end.y + 220],
      ctx.rnd() < 0.7 ? top : !top,
      ctx.r + 3,
      [48, 240],
      shy,
    );
    if (quick >= 0) return quick;
  }
  const far = G.isPhone ? 320 : 420;
  const maxStep = dive ? far : Math.min(far, k.len * 1.35 + 60);
  const lo = clamp(k.home - far, 72, G.high - 160);
  const hi = clamp(k.home + far, lo + 80, G.high - 76);
  const y0 = Math.max(lo, viewBand[0]);
  const y1 = Math.max(y0 + 80, Math.min(hi, viewBand[1]));
  const forward = G.pick(
    ctx.rnd,
    [end.x + dir[0] * 70, end.y + dir[1] * 70],
    [y0, y1],
    !dive && mood < 0.78,
    ctx.r + 3,
    [56, maxStep],
    shy,
  );
  if (forward >= 0) return forward;
  const sameFloor = G.pick(ctx.rnd, [end.x, end.y], [lo, hi], top, ctx.r + 3, [48, maxStep], shy);
  if (sameFloor >= 0) return sameFloor;
  return G.pick(ctx.rnd, [end.x, end.y], [lo, hi], !top, ctx.r + 3, [48, maxStep], shy);
}

function finishNextWay(
  ctx: PlannerContext,
  k: Snake,
  cells: number[] | null,
  head: { readonly x: number; readonly y: number; readonly dx: number; readonly dy: number },
  last: WayPoint,
  pressed: boolean,
): void {
  const retryDelay = pressed ? 0.03 : 0.25;
  const keepTrying = k.hurry > 0 || (k.wings && ctx.eager && !canSnakeTakeOff(k));
  if (cells === null || cells.length < 3) {
    if (!keepTrying) k.rest = 11 + ctx.rnd() * 13;
    k.later = ctx.time + retryDelay;
    return;
  }
  reserveOtherSnakes(ctx.ground, ctx.list, k);
  const berth = berthOf(ctx.r, k);
  const close = k.hurry > 0 ? berth * clamp(1.1 - k.tries * 0.06, 0.75, 1) : berth;
  const leaves: 0 | 1 | 2 = k.hurry > 0 ? (k.tries > 10 ? 2 : 1) : 0;
  const planned = planWay(ctx.ground, cells, {
    head,
    phase: k.phase + ctx.rnd() * 3,
    berth,
    close,
    leaves,
    last,
  });
  if (planned === null) {
    if (!keepTrying) k.rest = 11 + ctx.rnd() * 13;
    k.later = ctx.time + retryDelay;
    k.tries += 1;
    return;
  }
  k.way.push(...planned);
  k.tries = 0;
}

function isPressedForWay(k: Snake): boolean {
  if (k.hurry > 0 || k.scared > 0) return true;
  return k.mode === "fly" && endOfSnake(k) - k.s < 160;
}

function markHurryIfTight(G: Ground, k: Snake, end: WayPoint, top: boolean): void {
  if (k.hurry <= 0 && k.mode !== "fly" && end.under === 0 && G.clear(end.x, end.y, top, 20) < G.r) {
    k.hurry = 1;
  }
}

export function buildWayJob(
  ctx: PlannerContext,
  k: Snake,
  shy: ShySpot | null,
  viewBand: readonly [number, number],
): SearchJob | null {
  const end = k.way.at(-1);
  if (end === undefined) return null;
  const G = ctx.ground;
  const prev = k.way[Math.max(0, k.way.length - 2)] ?? end;
  const l = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
  const dx = (end.x - prev.x) / l;
  const dy = (end.y - prev.y) / l;
  const top = end.on >= 0 && end.m > 0.5;
  markHurryIfTight(G, k, end, top);
  const pressed = isPressedForWay(k);
  reserveOtherSnakes(G, ctx.list, k);
  const mood = ctx.rnd();
  const dive = !k.wings && shy === null && mood < 0.45;
  const goal = pickNextGoal(ctx, k, end, [dx, dy], pressed, dive, mood, shy, viewBand);
  if (goal < 0) {
    if (k.hurry <= 0 && !(k.wings && ctx.eager && !canSnakeTakeOff(k))) {
      k.rest = 11 + ctx.rnd() * 13;
    }
    k.later = ctx.time + 0.25;
    return null;
  }
  k.asked = true;
  return {
    of: k,
    run: G.search({
      start: G.at(end.x, end.y, top),
      goal,
      need: ctx.r + 7,
      seed: k.seed + k.tries * 1.7 + ctx.time * 0.05,
      shy,
      y0: 64,
      y1: G.high - 72,
      dir: [dx, dy],
      dive,
      avoidUnder: k.wings && k.scared <= 0,
    }),
    done: (cells) => {
      k.asked = false;
      finishNextWay(ctx, k, cells, { x: end.x, y: end.y, dx, dy }, end, pressed);
    },
  };
}

function buildAirLeadIn(x: number, tailY: number, headY: number): WayPoint[] {
  const dist = Math.abs(headY - tailY);
  const steps = Math.max(8, Math.ceil(dist / STEP));
  const out: WayPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    out.push({
      x,
      y: tailY + (headY - tailY) * t,
      on: -3,
      m: 0,
      h: 56,
      under: 0,
      bank: 0,
    });
  }
  return out;
}

export function startOffscreenFlight(
  ctx: PlannerContext,
  k: Snake,
  scroll: number,
  viewHigh: number,
): boolean {
  const W = ctx.ground.wide;
  const fromTop = scroll > viewHigh * 0.45;
  const dy = fromTop ? 1 : -1;
  const headY = fromTop ? scroll - 132 : scroll + viewHigh + 132;
  const tailY = headY - dy * (k.len + 28);
  reserveOtherSnakes(ctx.ground, ctx.list, k);
  for (let t = 0; t < 12; t += 1) {
    const entryX = W * (0.2 + 0.6 * ctx.rnd());
    const leadIn = buildAirLeadIn(entryX, tailY, headY);
    const from = leadIn.at(-1);
    if (from === undefined) continue;
    const lean = t === 0 ? 1 : ctx.rnd() * 1.6 - 0.6;
    const flight = planFlight(ctx.ground, {
      from,
      dx: 0,
      dy,
      scroll,
      viewHigh,
      berth: berthOf(ctx.r, k),
      bodyLen: k.len,
      shortRoll: t > 4,
      verticalLift: true,
      flyBy: t > 8,
      lean,
      rnd: ctx.rnd,
    });
    if (flight === null || !isFlightClearOfOthers(flight, ctx.list, ctx.r, k)) continue;
    k.way = [...leadIn, ...flight];
    k.gone = 0;
    k.s = (leadIn.length - 1) * STEP;
    k.v = 210;
    k.open = 1;
    k.air = 1;
    k.mode = "fly";
    k.flown = false;
    k.hurry = 0;
    k.rest = 0;
    k.home = scroll + viewHigh * 0.5;
    return true;
  }
  return false;
}
