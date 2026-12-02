import type { ClientTrace, Scenario } from "@project/bench";
import type { Correction, GameDeathEvent, GameInput, GameTransport } from "@project/shared";
import { describe, expect, it } from "vitest";
import { BotClient } from "./client.js";

/** The trace hooks GameClientCore calls, reached past `private` for the test. */
interface Hooks {
  onInputSent(frames: GameInput[], tSent: number): void;
  onCorrection(correction: Correction, ack: number, tWall: number): void;
  onDeath(death: GameDeathEvent): void;
  trace: ClientTrace;
}

const correction = { magnitudePx: 0, hard: false, nudged: false } as unknown as Correction;
const frame = (seq: number) => ({ seq }) as unknown as GameInput;

describe("BotClient trace", () => {
  it("never stamps a dead snake's frame with a respawned snake's ack", () => {
    const bot = new BotClient({
      transport: {} as GameTransport,
      userId: "u1",
      name: "bot-1",
      behaviorKind: "wander",
      scenario: { seed: 1, respawnDelayMs: 60_000 } as unknown as Scenario,
      tunables: {} as never,
      tickRate: 20,
    });
    const hooks = bot as unknown as Hooks;
    for (let seq = 1; seq <= 4; seq++) hooks.onInputSent([frame(seq)], 100 + seq);
    hooks.onCorrection(correction, 2, 150);
    hooks.onDeath({ id: "u1" } as GameDeathEvent);
    // The respawn numbers from the ack again: seqs 3 and 4 come back
    hooks.onInputSent([frame(3)], 1000);
    hooks.onInputSent([frame(4)], 1050);
    hooks.onCorrection(correction, 4, 1100);
    const { trace } = hooks;
    expect(trace.inputs.map((i) => [i.seq, i.tAcked])).toEqual([
      [1, 150],
      [2, 150],
      [3, undefined],
      [4, undefined],
      [3, 1100],
      [4, 1100],
    ]);
  });
});
