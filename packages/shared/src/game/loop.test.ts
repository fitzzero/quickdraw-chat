import { afterEach, describe, it, expect, vi } from "vitest";
import type { PackedWorldItem, WorldSnapshot } from "../types/game.js";
import { GAME_FOOD_WINDOW, GAME_TICK_RATE } from "../types/game.js";
import { GameWorldSim } from "./world.js";
import { GameLoop, type GameLoopEmits } from "./loop.js";

/** What these loops' world stream sends: no stream here, so nothing packed. */
const SENT: PackedWorldItem = { b: "" };

function makeLoop(hasAudience?: () => boolean): {
  sim: GameWorldSim;
  loop: GameLoop;
  events: (keyof GameLoopEmits)[];
} {
  const sim = new GameWorldSim({ seed: 3, tunables: { npcCount: 2 } });
  const events: (keyof GameLoopEmits)[] = [];
  const loop = new GameLoop({
    sim,
    emit: {
      snapshot: (): PackedWorldItem => {
        events.push("snapshot");
        return SENT;
      },
      death: (): void => {
        events.push("death");
      },
      leaderboard: (): void => {
        events.push("leaderboard");
      },
    },
    hasAudience,
  });
  return { sim, loop, events };
}

describe("GameLoop idle gate", () => {
  it("freezes the sim when nobody plays and nobody watches", () => {
    const { loop, sim, events } = makeLoop(() => false);
    expect(loop.tickOnce()).toBeNull();
    loop.emitLeaderboard();
    expect(sim.tick).toBe(0);
    expect(events).toHaveLength(0);
  });

  it("spectators (audience) keep the NPC world ticking", () => {
    const { loop, sim, events } = makeLoop(() => true);
    expect(loop.tickOnce()).not.toBeNull();
    expect(sim.tick).toBe(1);
    expect(events).toContain("snapshot");
    loop.emitLeaderboard();
    expect(events).toContain("leaderboard");
  });

  it("a playing human keeps the sim ticking even with no audience callback", () => {
    const { loop, sim } = makeLoop();
    sim.addPlayer("u1", "Human");
    expect(loop.tickOnce()).not.toBeNull();
    expect(sim.tick).toBe(1);
  });
});

describe("GameLoop tick grid", () => {
  const period = 1000 / GAME_TICK_RATE;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A loop that starts at 0 on the test's own clock: `fireAt` runs its pending timer at that time. */
  function started(): {
    loop: GameLoop;
    sim: GameWorldSim;
    timers: { fire: () => void; ms: number }[];
    fireAt: (at: number) => void;
  } {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation((): number => now);
    const timers: { fire: () => void; ms: number }[] = [];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a test double of the global setTimeout: it records each tick's callback and delay, and hands back a stand-in with `unref` where Node returns a Timeout
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fire: () => void, ms: number) => {
      timers.push({ fire, ms });
      return { unref: (): undefined => undefined };
    }) as unknown as typeof setTimeout);
    const { loop, sim } = makeLoop((): boolean => true);
    loop.start();
    return {
      loop,
      sim,
      timers,
      fireAt: (at) => {
        now = at;
        timers.shift()?.fire();
      },
    };
  }

  it("aims each tick at a fixed grid, and starts the grid again after a stall", () => {
    const { loop, sim, timers, fireAt } = started();
    expect(timers.map((t) => t.ms)).toEqual([period]);
    // 0.4 ticks late: the next tick still lands on the grid (2), not a whole tick on
    fireAt(1.4 * period);
    expect(timers[0]?.ms).toBeCloseTo(0.6 * period, 6);
    fireAt(2 * period);
    expect(timers[0]?.ms).toBeCloseTo(period, 6);
    // more than 100 ms late (due at 3): one tick now, then the grid runs from here
    const stalled = 3 * period + 101;
    fireAt(stalled);
    expect(timers[0]?.ms).toBe(0);
    fireAt(stalled);
    expect(timers[0]?.ms).toBeCloseTo(period, 6);
    expect(sim.tick).toBe(4);

    loop.stop();
  });

  it("makes up for the ticks a 90 ms hold missed, and is back on its grid afterwards", () => {
    const { loop, sim, timers, fireAt } = started();
    fireAt(period);
    // the thread is held from the moment the second tick is due
    const free = 2 * period + 90;
    fireAt(free);
    while (timers[0]?.ms === 0) fireAt(free);
    // every tick of the grid ran, and the next one is due on it
    expect(sim.tick).toBe(Math.floor(free / period));
    expect(free + (timers[0]?.ms ?? 0)).toBeCloseTo((sim.tick + 1) * period, 6);

    loop.stop();
  });
});

describe("GameLoop food window", () => {
  function foodLoop(foodSpawnIntervalTicks: number): {
    loop: GameLoop;
    snapshots: WorldSnapshot[];
  } {
    const sim = new GameWorldSim({
      seed: 3,
      tunables: { npcCount: 0, initialFood: 0, foodSpawnIntervalTicks },
    });
    const snapshots: WorldSnapshot[] = [];
    const loop = new GameLoop({
      sim,
      emit: {
        snapshot: (s): PackedWorldItem => {
          snapshots.push(s);
          return SENT;
        },
        death: (): undefined => undefined,
        leaderboard: (): undefined => undefined,
      },
      hasAudience: (): boolean => true,
    });
    return { loop, snapshots };
  }

  it("repeats the food changes of the window's ticks in every snapshot, oldest first", () => {
    // a piece of food spawns every tick
    const { loop, snapshots } = foodLoop(1);
    for (let i = 0; i < GAME_FOOD_WINDOW + 4; i++) loop.tickOnce();
    expect(snapshots[2]?.food?.map((d) => d.tick)).toEqual([1, 2, 3]);
    const newest = snapshots.at(-1)?.food;
    expect(newest?.map((d) => d.tick)).toEqual(
      Array.from({ length: GAME_FOOD_WINDOW }, (_, i) => i + 5),
    );
    expect(newest?.every((d) => d.spawned?.length === 1)).toBe(true);
  });

  it("carries no food when no tick of the window changed it", () => {
    // the window after a spawn ends two ticks before the next one
    const every = GAME_FOOD_WINDOW + 2;
    const { loop, snapshots } = foodLoop(every);
    for (let i = 0; i < 2 * every - 1; i++) loop.tickOnce();
    const foodAt = (tick: number): number[] | undefined =>
      snapshots[tick - 1]?.food?.map((d) => d.tick);
    expect(foodAt(every - 1)).toBeUndefined();
    expect(foodAt(every + GAME_FOOD_WINDOW - 1)).toEqual([every]);
    expect(foodAt(every + GAME_FOOD_WINDOW)).toBeUndefined();
  });
});
