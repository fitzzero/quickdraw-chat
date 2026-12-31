// How the snakes live on the home page: mostly they rest, they make room for the mouse, they hurry off words when another
// look moves them, and after eight quiet seconds the one with wings flies.
import {
  JOINTS,
  type Snake,
  createSnake,
  isLandingBlocked,
  snakeOverWord,
  trimSnakeAfterLook,
  updateAllJoints,
  wouldCrowdOthers,
} from "./body";
import { Ground, type ShySpot } from "./ground";
import type { GroundLayout } from "./measure";
import {
  type PlannerContext,
  type SearchJob,
  buildWayJob,
  canSnakeTakeOff,
  endOfSnake,
  isSnakeOutOfView,
  placeInitialSnake,
  reserveOtherSnakes,
  startOffscreenFlight,
  startSnakeFlight,
} from "./planner";
import { STEP, clamp } from "./ways";

const MANY = 12;

export interface StepOptions {
  readonly pace: number;
  readonly scroll: number;
  readonly viewHigh: number;
  readonly pointer: readonly [number, number] | null;
  readonly idle: number;
  readonly isBusy: boolean;
  readonly isCalm: boolean;
  /** True in fast-clock tests so A* jobs advance by a deterministic node budget instead of wall clock. */
  readonly fastClock?: boolean;
}

export class SnakeWorld {
  list: Snake[] = [];
  ground: Ground | null = null;
  layoutKey = "";
  time = 0;
  r = 5;
  private isCalm = false;
  private job: SearchJob | null = null;
  private held = 0;
  private eager = false;
  private state = 20261226;

  private readonly rnd = (): number => {
    this.state = (this.state * 48271) % 2147483647;
    return this.state / 2147483647;
  };

  private plannerCtx(): PlannerContext | null {
    if (this.ground === null) return null;
    return {
      ground: this.ground,
      list: this.list,
      r: this.r,
      time: this.time,
      eager: this.eager,
      rnd: this.rnd,
    };
  }

  /** Settles a fresh population when the page opens or its width changes. */
  settle(layout: GroundLayout, halfWidth: number, isCalm: boolean): void {
    this.r = halfWidth;
    this.isCalm = isCalm;
    this.layoutKey = layout.key;
    const G = new Ground(layout, halfWidth);
    this.ground = G;
    this.job = null;
    this.list = [];
    const deskCount = Math.min(MANY, Math.max(6, Math.round(layout.high / 340)));
    const count = isCalm ? (layout.isPhone ? 3 : 5) : layout.isPhone ? 5 : deskCount;

    for (let i = 0; i < count; i += 1) {
      const snake = createSnake(i, count, layout, this.rnd);
      placeInitialSnake(G, this.r, this.rnd, snake, layout);
      if (snake.way.length > 0) {
        this.list.push(snake);
        reserveOtherSnakes(G, this.list, null);
      }
    }
    if (!isCalm && !this.list.some((k) => k.wings) && this.list[0] !== undefined) {
      this.list[0].wings = true;
    }
    updateAllJoints(this.list);
  }

  /** Syncs ground when window size or look changes; never rebuilds on scroll. */
  syncLayout(layout: GroundLayout, halfWidth: number, isCalm: boolean): void {
    if (this.ground === null || this.ground.wide !== layout.wide || this.isCalm !== isCalm) {
      this.settle(layout, halfWidth, isCalm);
      return;
    }
    if (this.layoutKey === layout.key && Math.abs(this.r - halfWidth) < 0.05) return;
    if (isCalm) {
      this.settle(layout, halfWidth, true);
      return;
    }
    this.r = halfWidth;
    this.layoutKey = layout.key;
    this.ground = new Ground(layout, halfWidth);
    this.job = null;
    for (const k of this.list) trimSnakeAfterLook(this.ground, this.r, k);
    reserveOtherSnakes(this.ground, this.list, null);
  }

  /** Advances rest timers after an intentional quiet sleep where zero frames were drawn. */
  wakeAfterSleep(seconds: number): void {
    if (seconds <= 0) return;
    this.time += seconds;
    for (const k of this.list) {
      if (k.rest > 0) k.rest = Math.max(0, k.rest - seconds);
    }
  }

  /** Advances the world by `dt` seconds. Returns how many snakes moved in this step. */
  step(dt: number, opts: StepOptions): number {
    const G = this.ground;
    if (G === null || this.list.length === 0) return 0;
    this.time += dt;
    if (opts.isCalm) {
      for (const k of this.list) k.still = true;
      return 0;
    }
    this.runJob(opts.isBusy, opts.fastClock === true);
    this.eager = opts.idle > 4.2;
    const urgent = this.list.some((k) => k.hurry > 0 && k.mode !== "fly");
    const pagePtr: ShySpot | null =
      opts.pointer === null
        ? null
        : { x: opts.pointer[0], y: opts.pointer[1] + opts.scroll, r: G.isPhone ? 76 : 114 };
    const slow = G.isPhone ? 0.78 : 1;
    let moving = 0;

    for (const k of this.list) {
      if (this.stepOne(k, dt, slow, urgent, pagePtr, opts)) moving += 1;
    }
    updateAllJoints(this.list);
    return moving;
  }

  private runJob(isBusy: boolean, fastClock: boolean): void {
    if (this.job === null) return;
    if (fastClock) {
      for (let chunk = 0; chunk < 8; chunk += 1) {
        const res = this.job.run.next();
        if (res.done === true) {
          const finished = this.job;
          this.job = null;
          finished.done(res.value);
          return;
        }
      }
      return;
    }
    const t0 = performance.now();
    const budget = isBusy ? 0.2 : 0.35;
    let res = this.job.run.next();
    while (res.done !== true && performance.now() - t0 < budget) res = this.job.run.next();
    if (res.done === true) {
      const finished = this.job;
      this.job = null;
      finished.done(res.value);
    }
  }

  private askWay(k: Snake, shy: ShySpot | null, viewBand: readonly [number, number]): void {
    if (this.job !== null || k.way.length === 0) return;
    const ctx = this.plannerCtx();
    if (ctx !== null) this.job = buildWayJob(ctx, k, shy, viewBand);
  }

  private maybeSwoopFromOffscreen(k: Snake, urgent: boolean, opts: StepOptions): boolean {
    const activeFly = k.mode === "fly" && this.isActiveInView(k, opts.scroll, opts.viewHigh);
    if (!k.wings || activeFly || k.hurry > 0 || urgent || opts.isBusy) return false;
    if (opts.idle < 7.8 || this.time <= k.tired) return false;
    if (!isSnakeOutOfView(k, opts.scroll, opts.viewHigh)) return false;
    const ctx = this.plannerCtx();
    if (ctx === null) return false;
    if (this.job?.of === k) {
      this.job = null;
      k.asked = false;
    }
    return startOffscreenFlight(ctx, k, opts.scroll, opts.viewHigh);
  }

  private isNearScroll(k: Snake, scroll: number, viewHigh: number): boolean {
    return k.box[1] < scroll + viewHigh + 72 && k.box[1] + k.box[3] > scroll - 72;
  }

  private shouldSleepOffscreen(
    k: Snake,
    scroll: number,
    viewHigh: number,
    opts: StepOptions,
  ): boolean {
    if (this.isNearScroll(k, scroll, viewHigh) || k.hurry > 0) return false;
    if (k.mode === "fly") return !this.isActiveInView(k, scroll, viewHigh);
    return !(k.wings && opts.idle >= 7.8 && this.time > k.tired && !opts.isBusy);
  }

  private trimWayAhead(k: Snake, extraSteps: number): void {
    let cut = Math.min(k.way.length, Math.ceil(k.s / STEP) - k.gone + extraSteps);
    while (cut < k.way.length) {
      const m = k.way[cut - 1]?.m ?? 0;
      if (m <= 0 || m >= 1) break;
      cut += 1;
    }
    k.way.length = Math.max(2, cut);
  }

  private updateScared(k: Snake, dt: number, dist: number, trigger: number): void {
    const wasScared = k.scared > 0;
    k.scared = Math.max(0, k.scared - dt);
    if (dist < trigger) {
      k.scared = 1.1;
      return;
    }
    if (wasScared && k.scared === 0 && k.mode !== "fly" && k.hurry <= 0) {
      this.trimWayAhead(k, 8);
    }
  }

  private stepOne(
    k: Snake,
    dt: number,
    slow: number,
    urgent: boolean,
    pagePtr: ShySpot | null,
    opts: StepOptions,
  ): boolean {
    const G = this.ground;
    if (G === null) return false;
    const dist = pagePtr === null ? 1e9 : this.pointerDist(k, pagePtr);
    this.updateScared(k, dt, dist, G.isPhone ? 48 : 68);
    if (k.wings && opts.idle < 1 && k.tired > this.time + 6.5) {
      k.tired = this.time + 6.5;
    }

    this.maybeSwoopFromOffscreen(k, urgent, opts);
    if (this.shouldSleepOffscreen(k, opts.scroll, opts.viewHigh, opts)) {
      k.still = true;
      return false;
    }
    const end = endOfSnake(k);
    const left = end - k.s;
    if (k.hurry > 0) {
      k.hurry -= dt;
      if (k.hurry <= 0) k.hurry = snakeOverWord(G, this.r, k) ? 1 : 0;
    }
    if (k.mode === "fly") this.stepFlying(k, dt, slow, left, urgent, opts);
    else this.stepGround(k, dt, slow, left, urgent, pagePtr, opts);
    return this.advanceBody(k, dt, end);
  }

  private replanMidAir(k: Snake, opts: StepOptions): void {
    const ctx = this.plannerCtx();
    if (ctx === null) return;
    const prev = k.way;
    k.way = prev.slice(0, Math.ceil(k.s / STEP) - k.gone + 5);
    if (startSnakeFlight(ctx, k, opts.scroll, opts.viewHigh, false, 1)) k.astray = false;
    else k.way = prev;
  }

  private flyingSpeedGoal(isUp: boolean, z: number, flown: boolean, left: number): number {
    const airSpeed = z > 20 ? 430 : 185;
    const groundSpeed = flown ? 115 : 185;
    const raw = isUp ? airSpeed : groundSpeed;
    return left < 90 ? Math.min(raw, 18 + left * 1.4) : raw;
  }

  private maybeAskLandingCrawl(k: Snake, left: number, urgent: boolean, opts: StepOptions): void {
    if (left >= k.len + 28 || k.asked || opts.isBusy || this.time <= k.later) return;
    const tailIdx = clamp(Math.floor((k.s - k.len) / STEP) - k.gone, 0, k.way.length - 1);
    if (k.flown && k.way[tailIdx]?.on !== -3) return;
    if (urgent && left >= 120) return;
    const endY = k.way.at(-1)?.y ?? opts.scroll + opts.viewHigh * 0.5;
    const maxH = (this.ground?.high ?? 2000) - 72;
    this.askWay(k, null, [Math.max(64, endY - 280), Math.min(maxH, endY + 280)]);
  }

  private finishLanding(k: Snake): void {
    k.mode = "rest";
    k.v = 0;
    k.goal = 0;
    k.open = 0;
    k.air = 0;
    k.up = 1;
    k.rest = 20 + this.rnd() * 16;
    k.tired = this.time + 28 + this.rnd() * 14;
    this.trimWayAhead(k, 1);
  }

  private updateWingMotion(k: Snake, idx: number, isUp: boolean, z: number, dt: number): void {
    k.open += ((isUp || !k.flown ? 1 : 0) - k.open) * (1 - Math.exp(-6 * dt));
    k.air += ((z > 12 ? 1 : 0) - k.air) * (1 - Math.exp(-5 * dt));
    const climb = (k.way[clamp(idx + 6, 0, k.way.length - 1)]?.h ?? z) - z;
    k.flap += dt * (7 + clamp(climb / 8, -0.6, 1) * 6);
    const tailIdx = clamp(Math.floor((k.s - k.len) / STEP) - k.gone, 0, k.way.length - 1);
    if (k.flown && !isUp && k.way[tailIdx]?.on !== -3) {
      this.finishLanding(k);
    }
  }

  private stepFlying(
    k: Snake,
    dt: number,
    slow: number,
    left: number,
    urgent: boolean,
    opts: StepOptions,
  ): void {
    const idx = clamp(Math.round(k.s / STEP) - k.gone, 0, k.way.length - 1);
    const cur = k.way[idx];
    const isUp = cur?.on === -3;
    const z = isUp ? cur.h : 0;
    if (z > 24) {
      k.flown = true;
      if ((k.astray || isLandingBlocked(this.list, this.r, k)) && this.job === null) {
        this.replanMidAir(k, opts);
      }
    }
    if (k.astray && left < 200) k.astray = false;
    k.goal = this.flyingSpeedGoal(isUp, z, k.flown, left);
    k.v += (k.goal * slow - k.v) * (1 - Math.exp(-2.6 * dt));
    this.maybeAskLandingCrawl(k, left, urgent, opts);
    this.updateWingMotion(k, idx, isUp, z, dt);
  }

  private tryTakeOff(k: Snake, opts: StepOptions): boolean {
    if (!k.wings || opts.idle < 7.8 || this.time <= k.tired || k.scared > 0 || opts.isBusy) {
      return false;
    }
    if ((this.job !== null && this.job.of !== k) || !canSnakeTakeOff(k)) return false;
    const ctx = this.plannerCtx();
    if (ctx === null) return false;
    if (this.job?.of === k) {
      this.job = null;
      k.asked = false;
    }
    const prev = k.way;
    k.way = prev.slice(0, Math.min(prev.length, Math.ceil(k.s / STEP) - k.gone + 2));
    const lean = this.held > 0 ? this.rnd() * 1.4 - 0.4 : 1;
    if (startSnakeFlight(ctx, k, opts.scroll, opts.viewHigh, this.held > 6, lean)) {
      this.held = 0;
      return true;
    }
    k.way = prev;
    this.held += 1;
    return false;
  }

  private isEagerForSky(k: Snake): boolean {
    return k.wings && this.eager && this.time > k.tired && !canSnakeTakeOff(k);
  }

  private crawlSpeed(k: Snake, pace: number, slow: number): number {
    if (k.scared > 0) return pace * 5 * slow;
    if (k.hurry > 0) return pace * 4.8 * slow;
    if (this.isEagerForSky(k)) return pace * 3.2 * slow;
    return pace * (0.86 + 0.26 * Math.sin(k.seed)) * slow;
  }

  private maybeContinueCrawl(
    k: Snake,
    left: number,
    urgent: boolean,
    pagePtr: ShySpot | null,
    opts: StepOptions,
  ): void {
    if (left >= 68 || k.asked || k.scared > 0 || this.time <= k.later) return;
    if ((opts.isBusy || urgent) && k.hurry <= 0) return;
    if (!this.isEagerForSky(k) && this.rnd() < 0.88 && left < 36 && k.hurry <= 0) {
      if (snakeOverWord(this.ground, this.r, k)) k.hurry = 1;
      else k.rest = 32 + this.rnd() * 34;
      return;
    }
    this.askWay(k, pagePtr, [opts.scroll - 100, opts.scroll + opts.viewHigh + 100]);
  }

  private wakeIfScaredOrEager(
    k: Snake,
    left: number,
    pagePtr: ShySpot | null,
    isBusy: boolean,
  ): void {
    if (k.scared > 0) {
      k.rest = 0;
      if (left < 150 && !k.asked && !isBusy && this.time > k.later) {
        const shy = pagePtr === null ? null : { ...pagePtr, r: pagePtr.r * 1.6 };
        this.askWay(k, shy, [64, (this.ground?.high ?? 2000) - 72]);
      }
      return;
    }
    if (this.isEagerForSky(k)) {
      k.rest = 0;
    }
  }

  private stepGround(
    k: Snake,
    dt: number,
    slow: number,
    left: number,
    urgent: boolean,
    pagePtr: ShySpot | null,
    opts: StepOptions,
  ): void {
    k.open = k.open < 0.002 ? 0 : k.open * Math.exp(-4 * dt);
    k.air = k.air < 0.002 ? 0 : k.air * Math.exp(-4 * dt);
    if (this.tryTakeOff(k, opts)) return;

    this.wakeIfScaredOrEager(k, left, pagePtr, opts.isBusy);
    if (k.rest > 0) {
      k.rest = Math.max(0, k.rest - dt);
      k.goal = 0;
    } else {
      k.goal = this.crawlSpeed(k, opts.pace, slow);
      this.maybeContinueCrawl(k, left, urgent, pagePtr, opts);
    }
    k.goal = Math.min(k.goal, Math.max(0, left * 2.2));
    k.v += (k.goal - k.v) * (1 - Math.exp(-(k.scared > 0 ? 9 : 3.2) * dt));
    if (k.goal === 0 && k.v < 0.7) k.v = 0;
    k.mode = k.v > 0 ? "crawl" : "rest";
  }

  private stopAtNeighbor(k: Snake): void {
    k.v = 0;
    this.trimWayAhead(k, 1);
    if (k.hurry <= 0 && k.scared <= 0 && k.mode !== "fly") {
      k.rest = 11 + this.rnd() * 13;
      k.mode = "rest";
    } else if (!k.asked && this.time > k.later) {
      this.askWay(k, null, [Math.max(64, k.home - 400), (this.ground?.high ?? 2000) - 72]);
    }
  }

  private clampCrowdStep(k: Snake, stepDist: number, end: number): number {
    if (stepDist <= 0) return stepDist;
    const headIdx = clamp(Math.round(k.s / STEP) - k.gone, 0, k.way.length - 1);
    const cur = k.way[headIdx];
    if (cur?.on === -3 && cur.h > 14) return stepDist;
    if (!wouldCrowdOthers(this.list, this.r, k, Math.min(end, k.s + stepDist))) return stepDist;
    this.stopAtNeighbor(k);
    return 0;
  }

  private advanceBody(k: Snake, dt: number, end: number): boolean {
    if (k.v > 0 && this.rnd() < dt * 0.4) k.tongue = 1;
    k.tongue = Math.max(0, k.tongue - dt * 2.8);
    const up0 = k.up;
    const wantUp = k.mode === "rest" ? 1 : 0;
    k.up += (wantUp - k.up) * (1 - Math.exp(-6.5 * dt));
    if (Math.abs(wantUp - k.up) < 0.01) k.up = wantUp;

    const stepDist = this.clampCrowdStep(k, k.v * k.steep * dt, end);
    k.s = Math.min(end, k.s + stepDist);
    k.still = k.v === 0 && k.tongue === 0 && k.open === 0 && k.air === 0 && k.up === up0;

    const cut = Math.floor((k.s - k.len) / STEP) - k.gone - 20;
    if (cut > 90) {
      k.way.splice(0, cut);
      k.gone += cut;
    }
    return !k.still;
  }

  private pointerDist(k: Snake, p: ShySpot): number {
    if ((k.joints[0]?.z ?? 0) > 40) return 1e9;
    let best = 1e9;
    for (let i = 0; i < JOINTS; i += 2) {
      const j = k.joints[i];
      if (j === undefined) continue;
      const d = Math.hypot(j.x - p.x, j.y - p.y);
      if (d < best) best = d;
    }
    return best;
  }

  private wingedWaitSec(
    k: Snake,
    scroll: number,
    viewHigh: number,
    idle: number,
    sleptSec: number,
  ): number {
    const untilTired = Math.max(0, k.tired - (this.time + sleptSec));
    const needEagerCrawl =
      !isSnakeOutOfView(k, scroll, viewHigh) && !canSnakeTakeOff(k) && idle < 4.25;
    const readyAt = needEagerCrawl ? 4.25 : 7.82;
    const retryFloor = this.held > 8 ? 1.2 : 0.2;
    return Math.max(retryFloor, untilTired, readyAt - idle);
  }

  private isActiveInView(k: Snake, scroll: number, viewHigh: number): boolean {
    const near = this.isNearScroll(k, scroll, viewHigh);
    if (near && !k.still) return true;
    if (k.mode !== "fly") return false;
    return near || Math.abs(k.home - (scroll + viewHigh * 0.5)) < viewHigh * 0.65;
  }

  /** How long until the next picture is needed, in milliseconds. `Infinity` when everything can sleep. */
  nextWaitMs(
    scroll: number,
    viewHigh: number,
    idle: number,
    isCalm: boolean,
    sleptSec = 0,
  ): number {
    if (isCalm || this.list.length === 0) return Infinity;
    if (this.job !== null) return 0;
    let soonestSec = Infinity;
    for (const k of this.list) {
      const near = this.isNearScroll(k, scroll, viewHigh);
      if (this.isActiveInView(k, scroll, viewHigh)) return 0;
      if (near && k.rest > 0) soonestSec = Math.min(soonestSec, Math.max(0.05, k.rest - sleptSec));
      if (k.wings) {
        soonestSec = Math.min(soonestSec, this.wingedWaitSec(k, scroll, viewHigh, idle, sleptSec));
      }
    }
    return soonestSec < Infinity ? Math.max(16, Math.round(soonestSec * 1000)) : Infinity;
  }
}
