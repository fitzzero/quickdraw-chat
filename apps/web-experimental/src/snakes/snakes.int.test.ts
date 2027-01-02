// Twenty minutes of snake life on a fast clock, on a desk and on a phone: never on a word, never through the edge of a
// card, and no two closer than 6 pixels. Also checks mouse avoidance, scroll invariance, eight-second flight, and less motion.
import type { Rect } from "@fitzzero/quickdraw-ui/sketch";
import { describe, expect, it } from "vitest";
import { APART } from "../looks/look";
import { FEATURES } from "../pages/home-words";
import { JOINTS, type Joint, type Snake } from "./body";
import { thicknessAt } from "./draw";
import type { Ground } from "./ground";
import { SnakeWorld } from "./life";
import { type BoxRect, type GroundLayout, measureLayout } from "./measure";

type PutBox = (key: string, x: number, y: number, w: number, h: number) => void;

function putHeroBoxes(put: PutBox, isPhone: boolean, wide: number, high: number): number {
  const padX = isPhone ? 12 : 24;
  const padTop = isPhone ? 72 : 80;
  const pitchW = Math.min(640, wide - padX * 2);
  const pitchX = (wide - pitchW) / 2;
  let y = padTop;
  const treeW = isPhone ? 290 : 364;
  const treeH = isPhone ? 246 : 318;
  put(isPhone ? "Small tree" : "Tree", (wide - treeW) / 2, y, treeW, treeH);
  y += treeH + 12;
  put("Name", pitchX, y, pitchW, 68);
  y += 80;
  const tagH = isPhone ? 56 : 28;
  put("Tagline", pitchX, y, pitchW, tagH);
  y += tagH + 12;
  const subH = isPhone ? 75 : 50;
  put("Subtitle", pitchX, y, pitchW, subH);
  y += subH + 20;
  put("Play the demo", wide / 2 - 154, y, 144, 46);
  put("View on GitHub", wide / 2 + 10, y, 148, 46);
  y += 58;
  const chipsW = isPhone ? 260 : 420;
  const chipsH = isPhone ? 64 : 28;
  put("Built with", (wide - chipsW) / 2, y, chipsW, chipsH);
  y += chipsH + 16;
  const firstHigh = Math.max(y - padTop, Math.round(high * 0.76));
  put("First screen", padX, padTop, wide - padX * 2, firstHigh);
  return padTop + firstHigh + 16;
}

function putFeatureAndQuickStart(put: PutBox, isPhone: boolean, wide: number, secY: number): void {
  const padX = isPhone ? 12 : 24;
  const featOuterW = Math.min(1180, wide - padX * 2);
  const featX = (wide - featOuterW) / 2 + 12;
  const featInnerW = featOuterW - 24;
  put("Over", featX, secY + 32, featInnerW, 18);
  put("Promise", featX, secY + 62, featInnerW, isPhone ? 68 : 42);
  let cardTop = secY + (isPhone ? 142 : 116);
  const cols = isPhone ? 1 : 3;
  const gap = APART;
  const cardW = (featInnerW - gap * (cols - 1)) / cols;
  const cardH = 212;

  for (const [idx, feat] of FEATURES.entries()) {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = featX + col * (cardW + gap);
    const cy = cardTop + row * (cardH + gap);
    put(`Feature:${feat.id}`, cx, cy, cardW, cardH);
    put(`Sign:${feat.id}`, cx + 20, cy + 20, cardW - 40, 36);
    put(`Feature title:${feat.id}`, cx + 20, cy + 64, cardW - 40, 22);
    put(`Short:${feat.id}`, cx + 20, cy + 94, cardW - 40, 63);
    put(`View the code:${feat.id}`, cx + 20, cy + cardH - 38, cardW - 40, 18);
  }
  const rowsCount = Math.ceil(FEATURES.length / cols);
  cardTop += rowsCount * (cardH + gap) - gap + 32;

  const qsY = cardTop + 16;
  const qsOuterW = Math.min(876, wide - padX * 2);
  const qsX = (wide - qsOuterW) / 2 + 12;
  const qsInnerW = qsOuterW - 24;
  put("Over it", qsX, qsY + 32, qsInnerW, 18);
  put("In four commands", qsX, qsY + 62, qsInnerW, isPhone ? 68 : 42);
  const termY = qsY + (isPhone ? 142 : 116);
  put("Terminal", qsX, termY, qsInnerW, 176);
  put("Links", wide / 2 - 130, termY + 188, 260, 44);
  put("License", wide / 2 - 110, termY + 244, 220, 18);
  put("Quick start", qsX - 12, qsY, qsOuterW, termY + 294 - qsY);
}

/** Realistic home-page boxes matching `home-drawing.ts` and `home-look.ts`, on a desk (1280x800) or a phone (390x844). */
function fakeHomeRoom(isPhone: boolean, scroll = 0) {
  const wide = isPhone ? 390 : 1280;
  const high = isPhone ? 844 : 800;
  const boxes = new Map<string, Rect>();
  const put: PutBox = (key, x, y, w, h) => {
    boxes.set(key, { x, y: y - scroll, wide: w, high: h });
  };
  const secY = putHeroBoxes(put, isPhone, wide, high);
  putFeatureAndQuickStart(put, isPhone, wide, secY);
  return {
    wide,
    high,
    rectOf: (name: string, id?: string | number): Rect | undefined =>
      boxes.get(id === undefined ? name : `${name}:${String(id)}`),
  };
}

function distToCard(x: number, y: number, card: BoxRect): number {
  return Math.hypot(Math.max(card[0] - x, x - card[2], 0), Math.max(card[1] - y, y - card[3], 0));
}

function elevationOf(j: Joint): number {
  if (j.on === -3) return j.z;
  return j.on >= 0 ? 16 * j.m : 0;
}

function assertJointClear(
  G: Ground,
  r: number,
  snake: Snake,
  idx: number,
  j: Joint,
  cards: readonly BoxRect[],
): void {
  if (j.on === -3 || j.z > 6) return;
  const half = thicknessAt(idx, r) / 2;
  const wingExtra = snake.wings && idx >= 3 && idx <= 7 ? 3.2 : 0;
  if (!(j.under > 0 && j.on < 0)) {
    const onTop = j.on >= 0 && j.m >= 0.5;
    const minWord = half + wingExtra - 0.6;
    const clearDist = G.clear(j.x, j.y, onTop, minWord + 1);
    if (clearDist < minWord) {
      expect.fail(
        `snake ${String(snake.id)} joint ${String(idx)} on word (${clearDist.toFixed(2)} < ${minWord.toFixed(2)})`,
      );
    }
  }
  if (j.m <= 0.08 || j.m >= 0.92) return;
  const minCard = half - 0.8;
  for (const [cardIdx, card] of cards.entries()) {
    const cardDist = distToCard(j.x, j.y, card);
    if (cardDist < minCard) {
      expect.fail(
        `snake ${String(snake.id)} joint ${String(idx)} pierces card ${String(cardIdx)} at m=${j.m.toFixed(2)}`,
      );
    }
  }
}

function boxesOverlap(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean {
  return a[0] <= b[0] + b[2] && b[0] <= a[0] + a[2] && a[1] <= b[1] + b[3] && b[1] <= a[1] + a[3];
}

function minEdgeBetween(sA: Snake, sB: Snake, r: number): number {
  if (!boxesOverlap(sA.box, sB.box)) return Infinity;
  let minEdge = Infinity;
  for (let i = 0; i < JOINTS; i += 1) {
    const jA = sA.joints[i];
    if (jA === undefined) continue;
    const zA = elevationOf(jA);
    const rA = thicknessAt(i, r) / 2;
    for (let k = 0; k < JOINTS; k += 1) {
      const jB = sB.joints[k];
      if (jB === undefined) continue;
      const zB = elevationOf(jB);
      if (Math.abs(zA - zB) >= 14) continue;
      const edge = Math.hypot(jA.x - jB.x, jA.y - jB.y, zA - zB) - rA - thicknessAt(k, r) / 2;
      if (edge < minEdge) minEdge = edge;
    }
  }
  return minEdge;
}

function assertInvariants(world: SnakeWorld, layout: GroundLayout): void {
  const G = world.ground;
  if (G === null) {
    expect.fail("expected world.ground to be initialized");
  }
  for (const snake of world.list) {
    for (let idx = 0; idx < JOINTS; idx += 1) {
      const j = snake.joints[idx];
      if (j !== undefined) assertJointClear(G, world.r, snake, idx, j, layout.cards);
    }
  }
  for (let a = 0; a < world.list.length; a += 1) {
    const sA = world.list[a];
    if (sA === undefined) continue;
    for (let b = a + 1; b < world.list.length; b += 1) {
      const sB = world.list[b];
      if (sB === undefined) continue;
      const minEdge = minEdgeBetween(sA, sB, world.r);
      if (minEdge < 6) {
        expect.fail(
          `snakes ${String(sA.id)} and ${String(sB.id)} closer than 6px (${minEdge.toFixed(2)})`,
        );
      }
    }
  }
}

interface SeenBehaviors {
  flight: boolean;
  overCard: boolean;
  underCard: boolean;
}

function recordBehaviors(world: SnakeWorld, seen: SeenBehaviors): void {
  for (const k of world.list) {
    if (k.mode === "fly" && (k.joints[0]?.z ?? 0) > 40) seen.flight = true;
    for (const j of k.joints) {
      if (j.on >= 0 && j.m === 1) seen.overCard = true;
      if (j.under > 0 && j.on < 0) seen.underCard = true;
    }
  }
}

function scrollAndIdle(
  cycle: number,
  dt: number,
  prevIdle: number,
  pageHigh: number,
  viewHigh: number,
): readonly [number, number] {
  const scroll =
    cycle < 15
      ? 0
      : cycle < 30
        ? Math.min(pageHigh - viewHigh, 520)
        : Math.max(0, pageHigh - viewHigh - 120);
  const scrolled = Math.abs(cycle - 15) < dt || Math.abs(cycle - 30) < dt || cycle < dt;
  return [scroll, scrolled ? 0 : prevIdle + dt];
}

describe("snakes on the home page", () => {
  for (const [label, isPhone, isBook, halfWidth] of [
    ["on a desk (20 minutes fast clock)", false, false, 5],
    ["in Book on a desk (20 minutes fast clock)", false, true, 6.8],
    ["on a phone (20 minutes fast clock)", true, false, 3.8],
  ] as const) {
    it(`keeps off words, card edges, and within >= 6px separation ${label}`, () => {
      const room = fakeHomeRoom(isPhone);
      const measured = measureLayout(room, isBook);
      expect(measured).toBeDefined();
      if (measured === undefined) return;

      const world = new SnakeWorld();
      world.settle(measured.layout, halfWidth, false);
      expect(world.list.length).toBeGreaterThanOrEqual(5);
      expect(world.list.length).toBeLessThanOrEqual(12);
      if (isPhone) expect(world.list.length).toBe(5);
      assertInvariants(world, measured.layout);

      const dt = 0.05;
      const seen: SeenBehaviors = { flight: false, overCard: false, underCard: false };
      let idle = 0;

      for (let step = 0; step < 24_000; step += 1) {
        const [scroll, nextIdle] = scrollAndIdle(
          (step * dt) % 45,
          dt,
          idle,
          measured.layout.high,
          room.high,
        );
        idle = nextIdle;
        world.step(dt, {
          pace: isBook ? 38 : 44,
          scroll,
          viewHigh: room.high,
          pointer: null,
          idle,
          isBusy: false,
          isCalm: false,
          fastClock: true,
        });
        recordBehaviors(world, seen);
        if (step % 6 === 0) assertInvariants(world, measured.layout);
      }

      expect(seen.flight, "the one with wings flew after 8 quiet seconds").toBe(true);
      expect(seen.overCard, "crawled over cards").toBe(true);
      expect(seen.underCard, "crawled under cards").toBe(true);
    });
  }

  it("does not rebuild ground on scroll, makes room for the mouse, and rests in reduced motion", () => {
    const room0 = fakeHomeRoom(false, 0);
    const roomScrolled = fakeHomeRoom(false, 480);
    const m0 = measureLayout(room0, false);
    const mScrolled = measureLayout(roomScrolled, false);
    expect(m0?.layout.key).toBe(mScrolled?.layout.key);

    if (m0 === undefined) return;
    const world = new SnakeWorld();
    world.settle(m0.layout, 5, false);
    const groundBefore = world.ground;
    if (mScrolled !== undefined) world.syncLayout(mScrolled.layout, 5, false);
    expect(world.ground).toBe(groundBefore);

    const target = world.list[0];
    expect(target).toBeDefined();
    if (target === undefined) return;
    const headBefore = { x: target.joints[0]?.x ?? 0, y: target.joints[0]?.y ?? 0 };
    for (let k = 0; k < 40; k += 1) {
      world.step(0.05, {
        pace: 44,
        scroll: 0,
        viewHigh: 800,
        pointer: [headBefore.x, headBefore.y],
        idle: 0,
        isBusy: false,
        isCalm: false,
        fastClock: true,
      });
    }
    const headAfter = { x: target.joints[0]?.x ?? 0, y: target.joints[0]?.y ?? 0 };
    expect(Math.hypot(headAfter.x - headBefore.x, headAfter.y - headBefore.y)).toBeGreaterThan(36);

    const calmWorld = new SnakeWorld();
    calmWorld.settle(m0.layout, 5, true);
    expect(calmWorld.list.length).toBe(5);
    expect(
      calmWorld.step(0.05, {
        pace: 44,
        scroll: 0,
        viewHigh: 800,
        pointer: [100, 100],
        idle: 20,
        isBusy: false,
        isCalm: true,
      }),
    ).toBe(0);
    expect(calmWorld.nextWaitMs(0, 800, 20, true)).toBe(Infinity);
  });

  it("takes off on every eight-second quiet cycle on desk and phone", () => {
    for (const isPhone of [false, true] as const) {
      const room = fakeHomeRoom(isPhone);
      const measured = measureLayout(room, false);
      expect(measured).toBeDefined();
      if (measured === undefined) continue;
      const world = new SnakeWorld();
      world.settle(measured.layout, isPhone ? 4 : 5, false);
      const winged = world.list.find((k) => k.wings);
      expect(winged).toBeDefined();
      if (winged === undefined) continue;

      const scroll = Math.min(1100, Math.max(0, measured.layout.high - room.high));
      for (let cycle = 0; cycle < 15; cycle += 1) {
        let sawFly = false;
        for (let step = 0; step < 190; step += 1) {
          const idle = step * 0.05;
          world.step(0.05, {
            pace: 34,
            scroll,
            viewHigh: room.high,
            pointer: null,
            idle,
            isBusy: false,
            isCalm: false,
            fastClock: true,
          });
          if (winged.mode === "fly" && idle >= 7.8 && idle <= 9.5) sawFly = true;
        }
        if (!sawFly) {
          expect.fail(
            `isPhone=${String(isPhone)} cycle=${String(cycle)} failed to fly: mode=${winged.mode} s=${winged.s.toFixed(1)} wayLen=${String(winged.way.length)} gone=${String(winged.gone)} tired=${winged.tired.toFixed(1)} time=${world.time.toFixed(1)} box=${JSON.stringify(winged.box)} lastWay=${JSON.stringify(winged.way.slice(-6))}`,
          );
        }
        for (let step = 0; step < 160; step += 1) {
          world.step(0.05, {
            pace: 34,
            scroll,
            viewHigh: room.high,
            pointer: null,
            idle: 0,
            isBusy: false,
            isCalm: false,
            fastClock: true,
          });
        }
      }
    }
  });
});
