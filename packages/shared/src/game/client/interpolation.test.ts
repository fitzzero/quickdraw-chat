/**
 * The remote interpolator at the two ticks a client may ask it for: the
 * playback timeline between two snapshots, and the present, which no
 * snapshot has reached (dead reckoning from the newest, the extrapolation
 * budget, the coast past it, and the glide that folds a new snapshot's
 * jump into the drawn head instead of a pop).
 */

import { describe, expect, it } from "vitest";
import type { PlayerSnap } from "../../types/game.js";
import { MAX_EXTRAPOLATION_S, RemoteInterpolator } from "./interpolation.js";

const TUNABLES = { baseSpeed: 180, boostSpeed: 300 };
const TICK_RATE = 20;
const TICK_S = 1 / TICK_RATE;
const BUDGET_TICKS = MAX_EXTRAPOLATION_S * TICK_RATE;
const FRAME_S = 1 / 60;

function snap(x: number, y: number, boost = false): PlayerSnap {
  return { id: "r", x, y, dx: 1, dy: 0, len: 10, boost, ack: 0 };
}

/** A remote that came along its heading to (0, 0) at tick 100. */
function moving(boost = false): RemoteInterpolator {
  const interp = new RemoteInterpolator(TUNABLES, TICK_RATE);
  const speed = boost ? TUNABLES.boostSpeed : TUNABLES.baseSpeed;
  interp.pushSnap(99, snap(-speed * TICK_S, 0, boost));
  interp.pushSnap(100, snap(0, 0, boost));
  return interp;
}

/** Renders frame by frame from `from` to `to` ticks, as a client does; the last position. */
function rendered(interp: RemoteInterpolator, from: number, to: number): { x: number; y: number } {
  let at = { x: 0, y: 0 };
  for (let tick = from; tick <= to; tick += FRAME_S * TICK_RATE) {
    at = interp.renderFrame(tick, FRAME_S) ?? at;
  }
  return at;
}

describe("RemoteInterpolator", () => {
  it("on the playback timeline, interpolates between the snapshots that bracket the tick", () => {
    const interp = new RemoteInterpolator(TUNABLES, TICK_RATE);
    interp.pushSnap(100, snap(0, 0));
    interp.pushSnap(101, snap(9, 0));
    expect(interp.renderFrame(100.5, FRAME_S)).toEqual({ x: 4.5, y: 0 });
  });

  it("at the present, advances the newest snapshot along its heading at its speed, by the estimate's lead", () => {
    const lead = 1.5;
    const at = moving().renderFrame(100 + lead, FRAME_S);
    expect(at?.x).toBeCloseTo(TUNABLES.baseSpeed * TICK_S * lead, 6);
    expect(at?.y).toBe(0);
    // boost picks the speed
    expect(moving(true).renderFrame(100 + lead, FRAME_S)?.x).toBeCloseTo(
      TUNABLES.boostSpeed * TICK_S * lead,
      6,
    );
  });

  it("holds past the budget: beyond MAX_EXTRAPOLATION_S the remote coasts to a stop", () => {
    const interp = moving();
    const budget = rendered(interp, 100, 100 + BUDGET_TICKS);
    expect(budget.x).toBeCloseTo(TUNABLES.baseSpeed * MAX_EXTRAPOLATION_S, 1);
    const coasted = rendered(interp, 100 + BUDGET_TICKS, 110);
    // the coast adds less than the budget again, then nothing
    expect(coasted.x).toBeGreaterThan(budget.x);
    expect(coasted.x - budget.x).toBeLessThan(budget.x);
    const held = rendered(interp, 110, 120);
    expect(held.x).toBeCloseTo(coasted.x, 3);
  });

  it("glides on a snapshot's arrival: one off the extrapolation moves the drawn head over a tenth of a second, not at once", () => {
    const interp = moving();
    const before = interp.renderFrame(101.5, FRAME_S);
    // the snake turned: the next snapshot is 40 px off where the heading put it
    interp.pushSnap(101, snap(9, 40));
    const first = interp.renderFrame(101.5 + FRAME_S * TICK_RATE, FRAME_S);
    expect(first).not.toBeNull();
    expect(before).not.toBeNull();
    if (first === null || before === null) return;
    // the first frame after the arrival moves a frame's worth, not the whole 40 px
    expect(Math.hypot(first.x - before.x, first.y - before.y)).toBeLessThan(8);
    // a second later the head is where the snapshots put it (an interpolator
    // with no history renders the raw target)
    const settled = rendered(interp, 101.5 + 2 * FRAME_S * TICK_RATE, 121.5);
    const fresh = new RemoteInterpolator(TUNABLES, TICK_RATE);
    fresh.pushSnap(100, snap(0, 0));
    fresh.pushSnap(101, snap(9, 40));
    const target = fresh.renderFrame(121.5, FRAME_S);
    expect(target).not.toBeNull();
    if (target === null) return;
    expect(Math.hypot(settled.x - target.x, settled.y - target.y)).toBeLessThan(0.5);
  });

  it("folds nothing on a snapshot that confirms the reckoning: a straight line at the present", () => {
    const interp = moving();
    const before = interp.renderFrame(101.5, FRAME_S);
    // the snake went straight: the snapshot lands where the heading said
    interp.pushSnap(101, snap(9, 0));
    const after = interp.renderFrame(101.5, FRAME_S);
    expect(after).toEqual(before);
  });

  it("guesses no way along an axis the snake did not move on", () => {
    // heading into the left wall, it slides down along it
    const atWall = new RemoteInterpolator(TUNABLES, TICK_RATE);
    atWall.pushSnap(100, { ...snap(10, 100), dx: -0.6, dy: 0.8 });
    atWall.pushSnap(101, { ...snap(10, 107.2), dx: -0.6, dy: 0.8 });
    const at = atWall.renderFrame(102, FRAME_S);
    expect(at?.x).toBe(10);
    expect(at?.y).toBeCloseTo(114.4, 6);
    // spawned a moment ago, it waits for its player's first input
    const waiting = new RemoteInterpolator(TUNABLES, TICK_RATE);
    waiting.pushSnap(100, snap(500, 500));
    expect(rendered(waiting, 100, 101)).toEqual({ x: 500, y: 500 });
    waiting.pushSnap(101, snap(500, 500));
    expect(rendered(waiting, 101, 110)).toEqual({ x: 500, y: 500 });
  });

  it("takes the same tick again for a repeat, not for a snake that stands still", () => {
    const interp = moving();
    interp.pushSnap(100, snap(0, 0));
    expect(interp.renderFrame(101, FRAME_S)?.x).toBeCloseTo(TUNABLES.baseSpeed * TICK_S, 6);
  });

  it("draws a snake where it is, without a glide, once the last drawn tick left the buffer (a hidden tab)", () => {
    const interp = moving();
    interp.renderFrame(100, FRAME_S);
    // nothing is drawn for 200 ticks: it goes on for 900 px, then a wall holds it
    for (let tick = 101; tick <= 300; tick++) {
      interp.pushSnap(tick, snap(Math.min((tick - 100) * 9, 900), 0));
    }
    expect(interp.renderFrame(297.5, 0.25)).toEqual({ x: 900, y: 0 });
  });

  it("folds nothing on the playback timeline when a snapshot lands past the rendered bracket", () => {
    const interp = new RemoteInterpolator(TUNABLES, TICK_RATE);
    interp.pushSnap(100, snap(0, 0));
    interp.pushSnap(101, snap(9, 0));
    const before = interp.renderFrame(100.5, FRAME_S);
    // the next snapshot is off the heading, but the rendered tick's bracket is unchanged
    interp.pushSnap(102, snap(9, 40));
    const after = interp.renderFrame(100.5, FRAME_S);
    expect(after).toEqual(before);
    expect(after).toEqual({ x: 4.5, y: 0 });
  });

  it("snaps, not glides, on an arrival that moves the rendered head MAX_GLIDE_PX or more", () => {
    const interp = new RemoteInterpolator(TUNABLES, TICK_RATE);
    interp.pushSnap(100, snap(0, 0));
    interp.renderFrame(101.5, FRAME_S);
    // a respawn-scale jump: the next frame draws the raw target at once
    interp.pushSnap(101, snap(9, 400));
    const fresh = new RemoteInterpolator(TUNABLES, TICK_RATE);
    fresh.pushSnap(100, snap(0, 0));
    fresh.pushSnap(101, snap(9, 400));
    expect(interp.renderFrame(101.5, FRAME_S)).toEqual(fresh.renderFrame(101.5, FRAME_S));
  });

  it("folds nothing while the target moves on: motion between frames is continuity, not a jump", () => {
    const interp = new RemoteInterpolator(TUNABLES, TICK_RATE);
    interp.pushSnap(100, snap(0, 0));
    interp.pushSnap(101, snap(9, 0));
    interp.pushSnap(102, snap(18, 0));
    // on the playback timeline, through a bracket boundary
    const drawn: number[] = [];
    for (let tick = 100.2; tick <= 101.8; tick += FRAME_S * TICK_RATE) {
      drawn.push(interp.renderFrame(tick, FRAME_S)?.x ?? -1);
    }
    for (let i = 1; i < drawn.length; i++) {
      // every frame a frame's worth of motion, nothing held back
      expect((drawn[i] ?? 0) - (drawn[i - 1] ?? 0)).toBeCloseTo(9 * FRAME_S * TICK_RATE, 3);
    }
  });
});
