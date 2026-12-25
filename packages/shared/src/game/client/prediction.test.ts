/**
 * The bots' prediction against the shared sim: a client that replays from
 * the snapshot decides each step as the server does, so a server step it
 * predicted costs no correction.
 */

import type { PlayerSnap } from "../../types/game.js";
import { GAME_INPUT_FRAMES_MAX, GAME_TICK_RATE } from "../../types/game.js";
import { stepMovement } from "../movement.js";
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
      const message = predictor.renderFrame(sim.dt, () => ({
        dx: snap.dx,
        dy: snap.dy,
        boost: true,
      }));
      sim.queueInputs("p1", message);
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
    const before = predictor.seq;
    let last = predictor.getRenderedPos().x;
    let fastest = 0;
    for (let i = 0; i < 27; i++) {
      predictor.renderFrame(0.2 * dt, aim);
      fastest = Math.max(fastest, predictor.getRenderedPos().x - last);
      last = predictor.getRenderedPos().x;
    }
    expect(predictor.seq - before).toBe(6);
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

  it("turns straight around the same way as a server that is a late frame behind", () => {
    const tunables = { ...DEFAULT_TUNABLES, npcCount: 0 };
    for (const side of [-0.05, 0.05]) {
      const sim = new GameWorldSim({ seed: 7, tunables });
      sim.addPlayer("p1", null);
      const snap = sim.step().snapshot.players[0];
      if (snap === undefined) throw new Error("no snapshot");
      const predictor = new LocalPredictor(tunables, sim.dt);
      predictor.initFromSnap(snap);
      // a point just ahead, a hair to one side: the snake runs over it and turns around
      const ahead = 1.5 * tunables.baseSpeed * sim.dt;
      const target = {
        x: snap.x + ahead * snap.dx - side * snap.dy,
        y: snap.y + ahead * snap.dy + side * snap.dx,
      };
      let server = snap;
      for (let i = 1; i <= GAME_TICK_RATE / 4; i++) {
        const message = predictor.renderFrame(sim.dt, () => ({
          dx: target.x - predictor.simPos.x,
          dy: target.y - predictor.simPos.y,
          boost: false,
        }));
        // the frame that starts the turn comes with the next one, a tick late
        if (i !== 3) sim.queueInputs("p1", message);
        server = sim.step().snapshot.players[0] ?? server;
      }
      const { x, y } = predictor.simDir;
      const apart = Math.atan2(x * server.dy - y * server.dx, x * server.dx + y * server.dy);
      expect(Math.abs(apart)).toBeLessThan(2 * tunables.turnRate * sim.dt);
    }
  });

  it("moves an aim nearly straight behind to the side it turns to, on the same path", () => {
    const tunables = { ...DEFAULT_TUNABLES, npcCount: 0 };
    const dt = 1 / GAME_TICK_RATE;
    const snap = { id: "p1", x: 500, y: 500, dx: 1, dy: 0, len: 10, boost: false, ack: 0 };
    for (let angle = -3.1; angle < 3.14; angle += 0.1) {
      const aim = { dx: Math.cos(angle), dy: Math.sin(angle), boost: false };
      const predictor = new LocalPredictor(tunables, dt);
      predictor.initFromSnap(snap);
      const sent = predictor.renderFrame(dt, () => aim).at(-1);
      if (sent === undefined) throw new Error("no frame");
      const straight = stepMovement(
        { x: 500, y: 500, dirX: 1, dirY: 0, len: 10 },
        { targetDx: aim.dx, targetDy: aim.dy, boost: false },
        tunables,
        dt,
      );
      expect(predictor.simDir.x).toBeCloseTo(straight.dirX, 3);
      expect(predictor.simDir.y).toBeCloseTo(straight.dirY, 3);
      // a quarter second of turning off straight behind, on the same side
      const most = Math.PI - tunables.turnRate / 4;
      const expected = Math.sign(angle) * Math.min(Math.abs(angle), most);
      expect(Math.atan2(sent.dy, sent.dx)).toBeCloseTo(expected, 2);
    }
  });

  it("sends its aim in thousandths and steps by it, as the server will", () => {
    const tunables = { ...DEFAULT_TUNABLES, npcCount: 0 };
    const dt = 1 / GAME_TICK_RATE;
    const from = { x: 500, y: 500, dx: 1, dy: 0, len: 10, boost: false };
    const predictor = new LocalPredictor(tunables, dt);
    predictor.initFromSnap({ id: "p1", ...from, ack: 0 });
    const message = predictor.renderFrame(dt, () => ({ dx: 3, dy: 0.2, boost: false }));
    expect(message).toEqual([{ seq: 1, dx: 0.998, dy: 0.067, boost: false }]);
    const server = stepMovement(
      { x: 500, y: 500, dirX: 1, dirY: 0, len: 10 },
      { targetDx: 0.998, targetDy: 0.067, boost: false },
      tunables,
      dt,
    );
    expect(predictor.simDir).toEqual({ x: server.dirX, y: server.dirY });
  });

  it("sends every step of a frame that hung, a quarter second of them at most, and four frames otherwise", () => {
    const dt = 1 / GAME_TICK_RATE;
    const predictor = new LocalPredictor(DEFAULT_TUNABLES, dt);
    const snap = { id: "p1", x: 500, y: 500, dx: 1, dy: 0, len: 10, boost: false, ack: 0 };
    predictor.initFromSnap(snap);
    const sent = (deltaS: number): number[] =>
      predictor
        .renderFrame(deltaS, () => ({ dx: 1, dy: 0, boost: false }))
        .map((frame) => frame.seq);
    expect(sent(0.4 * dt)).toEqual([]);
    expect(sent(0.7 * dt)).toEqual([1]);
    expect(sent(7 * dt)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(sent(dt)).toEqual([6, 7, 8, 9]);
    expect(sent(0.25 + 2 * dt)).toHaveLength(GAME_INPUT_FRAMES_MAX);
    predictor.onServerSnap({ ...snap, ack: predictor.seq });
    expect(sent(dt)).toHaveLength(1);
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
