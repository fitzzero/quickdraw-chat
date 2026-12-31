// Two floors of small squares on the home page: the page itself (also under the cards), and the tops of the cards.
// Because squares are too coarse to say how close a body comes, the real boxes of words, buttons and cards stand beside them.
import type { BoxRect, GroundLayout } from "./measure";

export interface ShySpot {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}
export interface TakenSpot {
  readonly x: number;
  readonly y: number;
  readonly under: boolean;
}

export interface SearchAsk {
  readonly start: number;
  readonly goal: number;
  readonly need: number;
  readonly seed: number;
  readonly shy: ShySpot | null;
  readonly y0: number;
  readonly y1: number;
  readonly dir?: readonly [number, number] | null;
  readonly dive?: boolean;
  readonly avoidUnder?: boolean;
}

export class Ground {
  readonly c: number;
  readonly w: number;
  readonly h: number;
  readonly n: number;
  readonly wide: number;
  readonly high: number;
  readonly isPhone: boolean;
  readonly r: number;
  readonly bodyHigh: number;
  readonly free: Float32Array;
  readonly isle: Int16Array;
  readonly used: Uint8Array;
  readonly cards: readonly BoxRect[];
  private readonly tight: Uint8Array;
  private readonly inks: Float32Array;
  private readonly g: Float32Array;
  private readonly from: Int32Array;
  private readonly seen: Uint32Array;
  private readonly heap: Int32Array;
  private readonly key: Float32Array;
  private run = 0;
  private takenSpots: Float32Array = new Float32Array(0);

  constructor(layout: GroundLayout, halfWidth: number) {
    this.r = halfWidth;
    this.bodyHigh = layout.isBook ? halfWidth * 0.85 : halfWidth * 2;
    this.wide = layout.wide;
    this.high = layout.high;
    this.isPhone = layout.isPhone;
    this.cards = layout.cards;
    this.c = layout.isPhone ? 9 : 12;
    this.w = Math.max(4, Math.ceil(layout.wide / this.c));
    this.h = Math.max(4, Math.ceil(layout.high / this.c));
    const n = this.w * this.h;
    this.n = n;
    this.free = new Float32Array(n * 2).fill(99);
    this.tight = new Uint8Array(n * 2);
    this.isle = new Int16Array(n).fill(-1);
    this.used = new Uint8Array(n * 2);
    this.g = new Float32Array(n * 2);
    this.from = new Int32Array(n * 2);
    this.seen = new Uint32Array(n * 2);
    this.heap = new Int32Array(n * 2 + 8);
    this.key = new Float32Array(n * 2 + 8);
    this.inks = new Float32Array(layout.inks.length * 5);
    this.markCards();
    this.markInks(layout);
    this.markBorders();
    this.spread(0);
    this.spread(n);
  }

  private markCards(): void {
    for (const [idx, [x0, y0, x1, y1]] of this.cards.entries()) {
      this.fillRect(x0, y0, x1 - x0, y1 - y0, (q) => {
        this.isle[q] = idx;
      });
    }
  }

  private markInks(layout: GroundLayout): void {
    const reach = this.r * 1.2 + 5;
    for (const [idx, { x0, y0, x1, y1, top }] of layout.inks.entries()) {
      const base = idx * 5;
      this.inks[base] = x0;
      this.inks[base + 1] = y0;
      this.inks[base + 2] = x1;
      this.inks[base + 3] = y1;
      this.inks[base + 4] = top ? 1 : 0;
      const offset = top ? this.n : 0;
      this.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4, (q) => {
        this.free[q + offset] = 0;
      });
      this.fillRect(x0 - reach, y0 - reach, x1 - x0 + reach * 2, y1 - y0 + reach * 2, (q) => {
        const cx = ((q % this.w) + 0.5) * this.c;
        const cy = (Math.floor(q / this.w) + 0.5) * this.c;
        const d = Math.hypot(Math.max(x0 - cx, cx - x1, 0), Math.max(y0 - cy, cy - y1, 0));
        if (d < reach - 6) this.free[q + offset] = 0;
        else if (d < reach) this.tight[q + offset] = 1;
      });
    }
  }

  private markBorders(): void {
    const { w, h, n, c, high } = this;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const q = y * w + x;
        if ((this.isle[q] ?? -1) < 0) this.free[q + n] = 0;
        if (x === 0 || x === w - 1 || y * c < 64 || y * c > high - 72 || y >= h - 2) {
          this.free[q] = 0;
        }
        if (!this.isPhone && x * c < 248 && y * c < 142) this.free[q] = 0;
      }
    }
  }

  private fillRect(
    x: number,
    y: number,
    wide: number,
    high: number,
    fn: (q: number) => void,
  ): void {
    const { c, w, h } = this;
    const x0 = Math.max(0, Math.floor(x / c));
    const x1 = Math.min(w - 1, Math.ceil((x + wide) / c) - 1);
    const y0 = Math.max(0, Math.floor(y / c));
    const y1 = Math.min(h - 1, Math.ceil((y + high) / c) - 1);
    for (let j = y0; j <= y1; j += 1) {
      for (let i = x0; i <= x1; i += 1) fn(j * w + i);
    }
  }

  private spread(offset: number): void {
    const { free: f, w, h, c } = this;
    const diag = c * 1.414;
    const relax = (q: number, s: number): void => {
      const a = Math.min((f[q - s] ?? 99) + c, (f[q - s * w] ?? 99) + c);
      const b = Math.min((f[q - s * w - s] ?? 99) + diag, (f[q - s * w + s] ?? 99) + diag);
      f[q] = Math.min(f[q] ?? 99, a, b);
    };
    for (let y = 1; y < h; y += 1) {
      for (let x = 1; x < w - 1; x += 1) relax(offset + y * w + x, 1);
    }
    for (let y = h - 2; y >= 0; y -= 1) {
      for (let x = w - 2; x > 0; x -= 1) relax(offset + y * w + x, -1);
    }
  }

  at(x: number, y: number, top: boolean): number {
    const i = Math.max(0, Math.min(this.w - 1, Math.floor(x / this.c)));
    const j = Math.max(0, Math.min(this.h - 1, Math.floor(y / this.c)));
    return j * this.w + i + (top ? this.n : 0);
  }

  room(x: number, y: number, top: boolean): number {
    const { w, h, c, free: f } = this;
    const u = Math.max(0, Math.min(w - 1.001, x / c - 0.5));
    const v = Math.max(0, Math.min(h - 1.001, y / c - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const o = (top ? this.n : 0) + j * w + i;
    const topRow = (f[o] ?? 0) * (1 - a) + (f[o + 1] ?? 0) * a;
    const botRow = (f[o + w] ?? 0) * (1 - a) + (f[o + w + 1] ?? 0) * a;
    return topRow * (1 - b) + botRow * b - c * 0.5;
  }

  /** Exact distance in pixels to the nearest word, button or obstacle on this floor. */
  clear(x: number, y: number, top: boolean, far: number): number {
    const A = this.inks;
    const floor = top ? 1 : 0;
    let d = far;
    for (let i = 0; i < A.length; i += 5) {
      if (A[i + 4] !== floor) continue;
      const dy = Math.max((A[i + 1] ?? 0) - y, y - (A[i + 3] ?? 0), 0);
      if (dy >= d) continue;
      const dx = Math.max((A[i] ?? 0) - x, x - (A[i + 2] ?? 0), 0);
      if (dx < d) d = Math.min(d, Math.hypot(dx, dy));
    }
    return d;
  }

  /** Exact card under this point, or -1. */
  cardAt(x: number, y: number): number {
    for (const [idx, c] of this.cards.entries()) {
      if (x > c[0] && x < c[2] && y > c[1] && y < c[3]) return idx;
    }
    return -1;
  }

  /** Marks where other snakes lie and where they plan to go, both on the grid and to the pixel. */
  taken(spots: readonly TakenSpot[]): void {
    this.used.fill(0);
    if (this.takenSpots.length !== spots.length * 2) {
      this.takenSpots = new Float32Array(spots.length * 2);
    }
    const radius = 2;
    for (const [idx, p] of spots.entries()) {
      this.takenSpots[idx * 2] = p.x;
      this.takenSpots[idx * 2 + 1] = p.y;
      const q = this.at(p.x, p.y, false);
      const cx = q % this.w;
      const cy = Math.floor(q / this.w);
      const yMin = Math.max(0, cy - radius);
      const yMax = Math.min(this.h - 1, cy + radius);
      const xMin = Math.max(0, cx - radius);
      const xMax = Math.min(this.w - 1, cx + radius);
      for (let j = yMin; j <= yMax; j += 1) {
        for (let i = xMin; i <= xMax; i += 1) {
          const k = j * this.w + i;
          const v = Math.abs(i - cx) < 2 && Math.abs(j - cy) < 2 ? 2 : 1;
          if (v > (this.used[k] ?? 0)) this.used[k] = v;
          if (v > (this.used[k + this.n] ?? 0)) this.used[k + this.n] = v;
        }
      }
    }
  }

  /** Nearest distance in pixels to any reserved spot of another snake. */
  nearestTaken(x: number, y: number, limit: number): number {
    const pts = this.takenSpots;
    let best = limit;
    for (let i = 0; i < pts.length; i += 2) {
      const dx = Math.abs((pts[i] ?? 0) - x);
      if (dx >= best) continue;
      const dy = Math.abs((pts[i + 1] ?? 0) - y);
      if (dy < best) best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
  }

  pick(
    rnd: () => number,
    from: readonly [number, number],
    band: readonly [number, number],
    top: boolean,
    need: number,
    range: readonly [number, number],
    shy: ShySpot | null,
  ): number {
    let best = -1;
    let bestScore = -1e9;
    const [fx, fy] = from;
    const [y0, y1] = band;
    const [near, far] = range;
    const minClear = this.r * 2.5 + 11;
    for (let k = 0; k < 90; k += 1) {
      const rx = rnd() * this.w * this.c;
      const ry = y0 + rnd() * Math.max(1, y1 - y0);
      const q = this.at(rx, ry, top);
      if ((this.free[q] ?? 0) < need || (this.used[q] ?? 0) > 0) continue;
      if (!top && (this.isle[q] ?? -1) >= 0) continue;
      const cx = (((q % this.n) % this.w) + 0.5) * this.c;
      const cy = (Math.floor((q % this.n) / this.w) + 0.5) * this.c;
      if (this.clear(cx, cy, top, need) < need) continue;
      if (this.nearestTaken(cx, cy, minClear) < minClear) continue;
      if (shy !== null && Math.hypot(cx - shy.x, cy - shy.y) < shy.r) continue;
      const d = Math.hypot(cx - fx, cy - fy);
      const score =
        -Math.abs(d - (near + far) / 2) / Math.max(1, far) + rnd() * 0.9 + (d < near ? -2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return best;
  }

  *search(ask: SearchAsk): Generator<undefined, number[] | null> {
    const { start: a, goal: b, seed } = ask;
    const { g, from, seen, heap, key, w, n } = this;
    const run = (this.run += 1);
    const open = { len: 0 };
    let count = 0;
    const bx = (b % n) % w;
    const by = Math.floor((b % n) / w);
    const guess = (q: number): number => {
      const k = q % n;
      const dx = Math.abs((k % w) - bx);
      const dy = Math.abs(Math.floor(k / w) - by);
      return dx + dy - 0.586 * Math.min(dx, dy);
    };
    const push = (q: number, v: number): void => {
      let i = open.len;
      open.len += 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if ((key[p] ?? 0) <= v) break;
        heap[i] = heap[p] ?? 0;
        key[i] = key[p] ?? 0;
        i = p;
      }
      heap[i] = q;
      key[i] = v;
    };
    const pop = (): number => {
      const top = heap[0] ?? 0;
      open.len -= 1;
      const q = heap[open.len] ?? 0;
      const v = key[open.len] ?? 0;
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= open.len) break;
        if (k + 1 < open.len && (key[k + 1] ?? 0) < (key[k] ?? 0)) k += 1;
        if ((key[k] ?? 0) >= v) break;
        heap[i] = heap[k] ?? 0;
        key[i] = key[k] ?? 0;
        i = k;
      }
      heap[i] = q;
      key[i] = v;
      return top;
    };
    g[a] = 0;
    seen[a] = run;
    from[a] = -1;
    push(a, guess(a));
    while (open.len > 0) {
      const q = pop();
      if (q === b) {
        const out: number[] = [];
        for (let k = q; k >= 0; k = from[k] ?? -1) out.push(k);
        return out.reverse();
      }
      count += 1;
      if (count % 260 === 0) yield undefined;
      if (count > 2600) return null;
      this.expandNode(q, ask, seed, run, guess, push);
    }
    return null;
  }

  private recentFloors(q: number, here: number): readonly [boolean, boolean] {
    if (here >= 0) return [false, false];
    const { n, isle, from } = this;
    const p1 = from[q] ?? -1;
    const p2 = p1 >= 0 ? (from[p1] ?? -1) : -1;
    const p3 = p2 >= 0 ? (from[p2] ?? -1) : -1;
    const isUnder = (v: number): boolean => v >= 0 && v < n && (isle[v] ?? -1) >= 0;
    return [p1 >= n || p2 >= n || p3 >= n, isUnder(p1) || isUnder(p2) || isUnder(p3)];
  }

  private inSearchBounds(nx: number, ny: number, ask: SearchAsk): boolean {
    if (nx < 1 || ny < 1 || nx >= this.w - 1 || ny >= this.h - 1) return false;
    const py = ny * this.c;
    return py >= ask.y0 && py <= ask.y1;
  }

  private expandNode(
    q: number,
    ask: SearchAsk,
    seed: number,
    run: number,
    guess: (cell: number) => number,
    push: (cell: number, cost: number) => void,
  ): void {
    const { w, n, isle, g } = this;
    const top = q >= n;
    const k = q % n;
    const x = k % w;
    const y = Math.floor(k / w);
    const gq = g[q] ?? 0;
    const here = isle[k] ?? -1;
    const [wasHigh, wasLow] = this.recentFloors(q, here);

    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inSearchBounds(nx, ny, ask)) continue;
        const m = ny * w + nx;
        const there = isle[m] ?? -1;
        this.tryFloors(
          q,
          top,
          here,
          [nx, ny, dx, dy],
          [m, there, wasHigh, wasLow, gq, seed, run],
          ask,
          guess,
          push,
        );
      }
    }
  }

  private tryFloors(
    q: number,
    top: boolean,
    here: number,
    step: readonly [number, number, number, number],
    state: readonly [number, number, boolean, boolean, number, number, number],
    ask: SearchAsk,
    guess: (cell: number) => number,
    push: (cell: number, cost: number) => void,
  ): void {
    const [nx, ny, dx, dy] = step;
    const [m, there, wasHigh, wasLow, gq, seed, run] = state;
    const isDiagonal = dx !== 0 && dy !== 0;
    for (const onTop of [false, true]) {
      if (!this.canStep(top, here, there, onTop, isDiagonal, [wasHigh, wasLow])) continue;
      const t = m + (onTop ? this.n : 0);
      const cost = this.stepCost(q, t, there, onTop, isDiagonal, [nx, ny], seed, ask);
      const v = gq + cost;
      if (this.seen[t] !== run || v < (this.g[t] ?? 0) - 1e-4) {
        this.seen[t] = run;
        this.g[t] = v;
        this.from[t] = q;
        push(t, v + guess(t));
      }
    }
  }

  private canStep(
    top: boolean,
    here: number,
    there: number,
    onTop: boolean,
    isDiagonal: boolean,
    recent: readonly [boolean, boolean],
  ): boolean {
    if (onTop && there < 0) return false;
    if (there >= 0 && (onTop ? recent[1] : recent[0])) return false;
    const bothCards = here >= 0 && there >= 0;
    if (bothCards && (here !== there || onTop !== top)) return false;
    const crossesRim = here < 0 !== there < 0;
    return !(crossesRim && isDiagonal);
  }

  private isBlockedStep(
    q: number,
    t: number,
    here: number,
    onTop: boolean,
    ask: SearchAsk,
  ): boolean {
    if (t === ask.goal) return false;
    const f = this.free[t] ?? 0;
    if (f <= 0 && !(onTop && here < 0) && (this.free[q] ?? 0) > 0) return true;
    return (this.used[t] ?? 0) > (this.used[q] ?? 0);
  }

  private roomPenalty(
    f: number,
    t: number,
    isEdge: boolean,
    need: number,
  ): readonly [number, number] {
    let mul = f < need && !isEdge ? 1 + ((need - f) / Math.max(1, need)) * 5 : 1;
    let add = 0;
    if (f <= 0) add += 40;
    else if ((this.tight[t] ?? 0) > 0) mul *= 2.5;
    const used = this.used[t] ?? 0;
    if (used > 0) add += 14 * used;
    return [mul, add];
  }

  private floorMultiplier(onTop: boolean, there: number, ask: SearchAsk): number {
    const dive = ask.dive === true;
    if (!onTop && there >= 0) {
      if (ask.avoidUnder === true) return 8;
      return dive ? 0.42 : 1.25;
    }
    return dive && onTop ? 2.5 : 1;
  }

  private stepCost(
    q: number,
    t: number,
    there: number,
    onTop: boolean,
    isDiagonal: boolean,
    pos: readonly [number, number],
    seed: number,
    ask: SearchAsk,
  ): number {
    const [nx, ny] = pos;
    const here = this.isle[q % this.n] ?? -1;
    if (this.isBlockedStep(q, t, here, onTop, ask)) return 1e9;
    const f = this.free[t] ?? 0;
    const isEdge = onTop && f < ask.need && (here < 0 || there !== here);
    const s =
      Math.sin(nx * 0.31 + seed * 3.1) +
      Math.sin(ny * 0.27 + seed * 1.7 + nx * 0.11) +
      Math.sin((nx + ny) * 0.17 + seed);
    const base = (isDiagonal ? 1.414 : 1) * (1 + 0.55 * (s / 3 + 0.5));
    const [roomMul, roomAdd] = this.roomPenalty(f, t, isEdge, ask.need);
    const floorMul = this.floorMultiplier(onTop, there, ask);
    return (base * roomMul + roomAdd) * floorMul + this.turnAndShyCost(pos, ask);
  }

  private turnAndShyCost(pos: readonly [number, number], ask: SearchAsk): number {
    const [nx, ny] = pos;
    let extra = 0;
    if (ask.dir !== undefined && ask.dir !== null) {
      const ax = (ask.start % this.n) % this.w;
      const ay = Math.floor((ask.start % this.n) / this.w);
      const ux = nx - ax;
      const uy = ny - ay;
      const l = Math.hypot(ux, uy);
      if (l > 0 && l < 7) {
        const back = 0.45 - (ux * ask.dir[0] + uy * ask.dir[1]) / l;
        if (back > 0) extra += back * 9;
      }
    }
    if (ask.shy !== null) {
      const d = Math.hypot((nx + 0.5) * this.c - ask.shy.x, (ny + 0.5) * this.c - ask.shy.y);
      if (d < ask.shy.r) extra += (1 - d / ask.shy.r) * 9;
    }
    return extra;
  }
}
