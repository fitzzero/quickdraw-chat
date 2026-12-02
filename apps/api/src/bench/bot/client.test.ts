import type { ClientTrace } from "@project/bench";
import { getScenario } from "@project/bench";
import type { Correction, GameDeathEvent, GameInput, GameTransport } from "@project/shared";
import { DEFAULT_TUNABLES, GAME_TICK_RATE } from "@project/shared";
import { describe, expect, it } from "vitest";
import { BotClient } from "./client.js";

/** The trace hooks GameClientCore calls, and the trace they fill. */
interface Hooks {
  onInputSent(frames: GameInput[], tSent: number): void;
  onCorrection(correction: Correction, ack: number, tWall: number): void;
  onDeath(death: GameDeathEvent): void;
  trace: ClientTrace;
}

/** Never started: the test calls the bot's hooks itself. */
const transport: GameTransport = {
  start: () => new Promise(() => {}),
  sendInput: () => {},
  requestKeyframe: () => Promise.resolve(),
  respawn: () => {},
  needsKeyframe: false,
  close: () => {},
};
const correction: Correction = { magnitudePx: 0, hard: false, nudged: false };
const frame = (seq: number): GameInput => ({ seq, dx: 1, dy: 0, boost: false });

describe("BotClient trace", () => {
  it("never stamps a dead snake's frame with a respawned snake's ack", () => {
    const scenario = getScenario("control-0ms");
    const bot = new BotClient({
      transport,
      userId: "u1",
      name: "bot-1",
      behaviorKind: "wander",
      scenario: { ...scenario, respawnDelayMs: 60_000 },
      tunables: DEFAULT_TUNABLES,
      tickRate: GAME_TICK_RATE,
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the hooks are private: the test plays GameClientCore
    const hooks = bot as unknown as Hooks;
    for (let seq = 1; seq <= 4; seq++) hooks.onInputSent([frame(seq)], 100 + seq);
    hooks.onCorrection(correction, 2, 150);
    hooks.onDeath({ id: "u1", len: 10 });
    // The respawn numbers from the ack again: seqs 3 and 4 come back
    hooks.onInputSent([frame(3)], 1000);
    hooks.onInputSent([frame(4)], 1050);
    hooks.onCorrection(correction, 4, 1100);
    expect(hooks.trace.inputs.map((i) => [i.seq, i.tAcked])).toEqual([
      [1, 150],
      [2, 150],
      [3, undefined],
      [4, undefined],
      [3, 1100],
      [4, 1100],
    ]);
  });
});
