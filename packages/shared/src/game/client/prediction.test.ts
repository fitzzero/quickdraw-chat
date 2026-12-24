/**
 * The bots' prediction against the shared sim: a client that replays from
 * the snapshot decides each step as the server does, so a server step it
 * predicted costs no correction.
 */

import type { PlayerSnap } from "../../types/game.js";
import { GAME_TICK_RATE } from "../../types/game.js";
import { DEFAULT_TUNABLES, GameWorldSim } from "../world.js";
import { describe, expect, it } from "vitest";
import { LATE_RATE_GAIN, LocalPredictor, NUDGE_LATE_RATE } from "./prediction.js";

describe("LocalPredictor", () => {
  it("predicts the last boosted step before the minimum length (the snapshot's own length)", () => {
    // a boosted tick burns its share of a second: a third of one is left after
    // the first, so one more boosted step, then none
    const burn = DEFAULT_TUNABLES.boostBurnPerSecond / GAME_TICK_RATE;
    const left = 10 + burn / 3;
    const tunables = { ...DEFAULT_TUNABLES, npcCount: 0, minLength: 10, startLength: left + burn };
    const sim = new GameWorldSim({ seed: 7, tunables });
    sim.addPlayer("p1", null);
    const first = sim.step().snapshot.players[0];
    if (first === undefined) throw new Error("no snapshot");
    sim.queueInputs("p1", [{ seq: 1, dx: first.dx, dy: first.dy, boost: true }]);
    const snap = sim.step().snapshot.players[0];
    if (snap === undefined) throw new Error("no snapshot");
    // tenths would say 10.0, and the client would predict a base step where the server boosts
    expect(snap.len).toBe(Math.fround(left));

    const predictor = new LocalPredictor(tunables, sim.dt);
    predictor.initFromSnap(snap);
    for (let i = 0; i < 3; i++) {
      const [message] = predictor.renderFrame(sim.dt, () => ({
        dx: snap.dx,
        dy: snap.dy,
        boost: true,
      }));
      sim.queueInputs("p1", message ?? []);
      const next = sim.step().snapshot.players[0];
      if (next === undefined) throw new Error("no snapshot");
      expect(predictor.onServerSnap(next).magnitudePx).toBeLessThan(0.2);
    }
  });

  it("moves its frame clock half a tick earlier when the server keeps saying late, at most once per half second", () => {
    const tunables = { ...DEFAULT_TUNABLES, npcCount: 0 };
    const dt = 1 / GAME_TICK_RATE;
    const predictor = new LocalPredictor(tunables, dt);
    const snap = { id: "p1", x: 500, y: 500, dx: 1, dy: 0, len: 10, boost: false, ack: 100 };
    predictor.initFromSnap(snap);
    const aim = (): { dx: number; dy: number; boost: boolean } => ({ dx: 1, dy: 0, boost: false });
    // one frame out (the snake moves), then a fifth of a tick into the next
    expect(predictor.renderFrame(dt, aim)).toHaveLength(1);
    predictor.renderFrame(0.2 * dt, aim);
    const seen = predictor.getRenderedPos();
    const at = (s: PlayerSnap): PlayerSnap => ({
      ...s,
      x: predictor.simPos.x,
      y: predictor.simPos.y,
    });

    // one late now and then is no nudge
    expect(predictor.onServerSnap(at({ ...snap, ack: 102 })).nudged).toBe(false);
    expect(predictor.onServerSnap(at({ ...snap, ack: 102, late: true })).nudged).toBe(false);
    for (let i = 0; i < 2 * GAME_TICK_RATE; i++) {
      predictor.onServerSnap(at({ ...snap, ack: 102, late: false }));
    }
    // late on a fifth of the snapshots, averaged over about a second: so many in a row (5 at 20 Hz)
    const enough = Math.ceil(Math.log(1 - NUDGE_LATE_RATE) / Math.log(1 - LATE_RATE_GAIN));
    const nudges = Array.from({ length: enough }, () =>
      predictor.onServerSnap(at({ ...snap, ack: 102, late: true })),
    ).map((c) => c.nudged);
    expect(nudges.indexOf(true)).toBe(enough - 1);
    // nothing moves at once: the frame clock gains the half tick over the next
    // five, 10 % faster, so frames leave half a tick earlier after it
    predictor.renderFrame(0, aim);
    expect(predictor.getRenderedPos().x).toBeCloseTo(seen.x, 6);
    // 0.2 ticks in, 5.4 on and 0.5 gained: six frames, where 5.6 ticks without
    // the nudge would make five; and what the player sees moves at most 10 %
    // faster on any frame, never by the half step at once
    const framePx = DEFAULT_TUNABLES.baseSpeed * 0.2 * dt;
    let frames = 0;
    let last = predictor.getRenderedPos().x;
    let fastest = 0;
    for (let i = 0; i < 27; i++) {
      frames += predictor.renderFrame(0.2 * dt, aim).length;
      fastest = Math.max(fastest, predictor.getRenderedPos().x - last);
      last = predictor.getRenderedPos().x;
    }
    expect(frames).toBe(6);
    expect(fastest).toBeLessThan(1.4 * framePx);

    // late again at once: not within half a second of the last nudge, at seq 102
    for (let i = 0; i <= enough; i++) {
      expect(predictor.onServerSnap(at({ ...snap, ack: 103, late: true })).nudged).toBe(false);
    }
    while (predictor.seq < 102 + GAME_TICK_RATE / 2 - 1) predictor.renderFrame(dt, aim);
    expect(predictor.onServerSnap(at({ ...snap, ack: 103, late: true })).nudged).toBe(false);
    predictor.renderFrame(dt, aim);
    expect(predictor.onServerSnap(at({ ...snap, ack: 103, late: true })).nudged).toBe(true);
  });

  it("never nudges on an ack past its newest frame alone, which a round trip under a tick looks like", () => {
    const predictor = new LocalPredictor(DEFAULT_TUNABLES, 1 / GAME_TICK_RATE);
    const snap = { id: "p1", x: 500, y: 500, dx: 1, dy: 0, len: 10, boost: false, ack: 100 };
    predictor.initFromSnap(snap);
    for (let ack = 101; ack <= 200; ack++) {
      expect(predictor.onServerSnap({ ...snap, ack }).nudged).toBe(false);
    }
  });
});
