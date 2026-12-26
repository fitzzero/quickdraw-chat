import { describe, expect, it } from "vitest";
import {
  PLAYBACK_DEAD_BAND_MS,
  PLAYBACK_MAX_MS,
  PLAYBACK_MEMORY_MS,
  PLAYBACK_MIN_MS,
  PLAYBACK_START_MS,
  PLAYBACK_WARP,
  PlaybackDelay,
} from "./playback-delay.js";
import { MAX_AHEAD_MS, MAX_BEHIND_MS, WorldClock } from "./world-clock.js";

const TICK_RATE = 40;
const TICK_MS = 1000 / TICK_RATE;
const FRAME_MS = 1000 / 60;

/**
 * Seeded randomness: the bench's mulberry32, here because the API's unit
 * lane runs before @project/bench is built (CI builds shared and db only).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A delay that saw `count` snapshots, the i-th `extra(i)` ms later than the fastest. */
function fed(count: number, extra: (i: number) => number): PlaybackDelay {
  const delay = new PlaybackDelay();
  for (let i = 0; i < count; i++) delay.observe(i * TICK_MS, 40 + extra(i), 40);
  return delay;
}

describe("PlaybackDelay", () => {
  it("starts at the fixed wait before it saw a snapshot", () => {
    expect(new PlaybackDelay().targetMs(40)).toBe(PLAYBACK_START_MS);
  });

  it("waits the shortest time on an even link", () => {
    expect(fed(100, () => 0).targetMs(40)).toBe(PLAYBACK_MIN_MS);
  });

  it("covers 98 of 100 snapshots", () => {
    // 100 snapshots, each a millisecond later than another one
    expect(fed(100, (i) => (i * 37) % 100).targetMs(40)).toBe(98);
  });

  it("keeps a spiky link's wait between its spikes, and leaves rare ones out", () => {
    // a spike a second, and one every five seconds
    expect(fed(800, (i) => (i % 40 === 0 ? 120 : 0)).targetMs(40)).toBe(120);
    expect(fed(800, (i) => (i % 200 === 0 ? 120 : 0)).targetMs(40)).toBe(PLAYBACK_MIN_MS);
  });

  it("never waits longer than the longest wait", () => {
    expect(fed(100, (i) => (i % 2 === 0 ? 0 : 400)).targetMs(40)).toBe(PLAYBACK_MAX_MS);
  });

  it("forgets a delay after its memory", () => {
    const delay = fed(400, () => 100);
    const from = 400 * TICK_MS;
    for (let at = from; at <= from + PLAYBACK_MEMORY_MS; at += TICK_MS) delay.observe(at, 40, 40);
    expect(delay.targetMs(40)).toBe(PLAYBACK_MIN_MS);
  });

  it("runs the render clock 5% fast or slow past the dead band, until the wait is right", () => {
    const delay = new PlaybackDelay();
    expect(delay.rate(50 + PLAYBACK_DEAD_BAND_MS, 50)).toBe(1);
    expect(delay.rate(51 + PLAYBACK_DEAD_BAND_MS, 50)).toBe(1 + PLAYBACK_WARP);
    expect(delay.rate(51, 50)).toBe(1 + PLAYBACK_WARP);
    expect(delay.rate(49.9, 50)).toBe(1);
    expect(delay.rate(49 - PLAYBACK_DEAD_BAND_MS, 50)).toBe(1 - PLAYBACK_WARP);
    expect(delay.rate(49, 50)).toBe(1 - PLAYBACK_WARP);
    expect(delay.rate(50, 50)).toBe(1);
  });
});

describe("WorldClock's render timeline", () => {
  /** One frame's ticks at the warp's fastest, and a rounding error. */
  const FASTEST_FRAME_TICKS = (FRAME_MS / TICK_MS) * (1 + PLAYBACK_WARP) + 1e-9;

  interface TestLink {
    /** One snapshot's trip, in ms. */
    trip: () => number;
    /** False sends them without `t`. */
    stamped: boolean;
  }

  interface TestClient {
    clock: WorldClock;
    link: TestLink;
    /** `frames` display frames; `deliver` false holds the snapshots back (a stall). */
    step: (frames: number, deliver?: boolean) => void;
    /** The render tick's advance over each of `frames` frames. */
    advances: (frames: number) => number[];
    /** Nothing is drawn for `ms`, then one frame: a hidden tab, or with `deliver` false a frozen page, which reads what arrived after that frame. */
    hide: (ms: number, deliver?: boolean) => void;
    /** A reconnect: what a stall held back never arrives (the stream doesn't replay it). */
    drop: () => void;
    latest: () => number;
    /** How far the render tick is behind the server's, in ms. */
    lateMs: () => number;
  }

  function client(link: Partial<TestLink> = {}): TestClient {
    const used: TestLink = { trip: () => 40, stamped: true, ...link };
    const clock = new WorldClock(TICK_RATE);
    let now = 10_000;
    let latest = 0;
    let nextTick = 1000;
    let nextSend = now;
    const firstSend = now;
    let held: { tick: number; sendT: number; at: number }[] = [];
    let lastAt = 0;
    /** Time passes: what was sent by now is on its way, what arrived is observed. */
    const pass = (ms: number, deliver: boolean): void => {
      now += ms;
      while (nextSend <= now) {
        // first in, first out
        lastAt = Math.max(lastAt, nextSend + used.trip());
        held.push({ tick: nextTick, sendT: nextSend, at: lastAt });
        nextTick += 1;
        nextSend += TICK_MS;
      }
      if (!deliver) return;
      const until = now;
      for (const snap of held.filter(({ at }) => at <= until)) {
        clock.observe(
          snap.tick,
          used.stamped ? snap.sendT : undefined,
          Math.max(snap.at, until - ms),
        );
        latest = snap.tick;
      }
      held = held.filter(({ at }) => at > until);
    };
    const step = (frames: number, deliver = true): void => {
      for (let f = 0; f < frames; f++) {
        pass(FRAME_MS, deliver);
        clock.advance(FRAME_MS / 1000, now);
      }
    };
    return {
      clock,
      link: used,
      step,
      advances: (frames) => {
        const out: number[] = [];
        for (let f = 0; f < frames; f++) {
          const before = clock.renderTick() ?? 0;
          step(1);
          out.push((clock.renderTick() ?? 0) - before);
        }
        return out;
      },
      hide: (ms, deliver = true) => {
        pass(ms, deliver);
        // the page counts a frame as 250 ms at most
        clock.advance(0.25, now);
      },
      drop: () => {
        held = [];
      },
      latest: () => latest,
      lateMs: () => now - firstSend - ((clock.renderTick() ?? 0) - 1000) * TICK_MS,
    };
  }

  /** The wait is the shortest one, give or take the dead band. */
  const atShortest = (waitMs: number | null): boolean =>
    Math.abs((waitMs ?? 0) - PLAYBACK_MIN_MS) <= PLAYBACK_DEAD_BAND_MS + 1e-6;

  it("goes from the fixed wait to the shortest one without a jump", () => {
    const { clock, step, advances } = client();
    step(4);
    expect(clock.waitMs()).toBeGreaterThan(PLAYBACK_START_MS - 5);
    for (const advance of advances(600)) {
      expect(advance).toBeGreaterThanOrEqual(0);
      expect(advance).toBeLessThanOrEqual(FASTEST_FRAME_TICKS);
    }
    expect(atShortest(clock.waitMs())).toBe(true);
  });

  it("waits as long as a jittery link needs, and no longer", () => {
    const rng = mulberry32(3);
    const { clock, step } = client({ trip: () => 40 + rng() * 60 });
    step(1200);
    expect(clock.waitMs()).toBeGreaterThan(50);
    expect(clock.waitMs()).toBeLessThan(70);
  });

  it("runs at most 100 ms past the newest snapshot, through jitter and stalls", () => {
    const rng = mulberry32(3);
    const { clock, step, latest } = client({ trip: () => 40 + rng() * 30 });
    let ahead = -Infinity;
    for (let f = 0; f < 2400; f++) {
      // a 250 ms stall every 8 s: too rare for the wait to cover
      step(1, f % 480 >= 15);
      const past = ((clock.renderTick() ?? 0) - latest()) * TICK_MS;
      ahead = Math.max(ahead, past);
      expect(past).toBeLessThanOrEqual(MAX_AHEAD_MS + 1e-6);
    }
    expect(ahead).toBeGreaterThan(MAX_AHEAD_MS / 2);
  });

  it("holds through a 500 ms stall, then catches up at the warp's pace", () => {
    const { clock, step, advances, latest } = client();
    step(1200);
    step(30, false);
    expect(((clock.renderTick() ?? 0) - latest()) * TICK_MS).toBeCloseTo(MAX_AHEAD_MS, 6);
    const grown = clock.waitMs() ?? 0;
    expect(grown).toBeGreaterThan(300);
    for (const advance of advances(60)) {
      expect(advance).toBeGreaterThanOrEqual(0);
      expect(advance).toBeLessThanOrEqual(FASTEST_FRAME_TICKS);
    }
    const given = grown - (clock.waitMs() ?? 0);
    expect(given).toBeGreaterThan(45);
    expect(given).toBeLessThanOrEqual(1000 * PLAYBACK_WARP + 1e-6);
  });

  it("is at most 600 ms late after a long stall", () => {
    const { clock, step } = client();
    step(600);
    step(180, false);
    step(1);
    expect(clock.waitMs()).toBeGreaterThanOrEqual(MAX_BEHIND_MS);
    expect(clock.waitMs()).toBeLessThanOrEqual(MAX_BEHIND_MS + FRAME_MS * (1 + PLAYBACK_WARP));
  });

  it("follows a route that gets slower or faster within a few seconds, and waits no longer than it needs", () => {
    const { clock, link, step, lateMs } = client();
    step(1200);
    // 60 ms slower: the world is shown 60 ms later, the wait is what it was
    link.trip = (): number => 100;
    step(420);
    expect(atShortest(clock.waitMs())).toBe(true);
    expect(lateMs()).toBeGreaterThan(105);
    // and back, once the memory holds the slow route alone
    step(1200);
    link.trip = (): number => 40;
    step(180);
    expect(atShortest(clock.waitMs())).toBe(true);
    expect(lateMs()).toBeLessThan(65);
  });

  it("starts again at the present when nothing was drawn for a while (a hidden tab)", () => {
    const { clock, step, hide, lateMs } = client();
    step(1200);
    const before = lateMs();
    hide(10_000);
    expect(lateMs()).toBeLessThan(before + 25);
    // a hitch is no such while: the estimate walks back
    hide(400);
    expect(lateMs()).toBeGreaterThan(before + 100);
    step(180);
    expect(clock.waitMs()).toBeLessThan(PLAYBACK_START_MS);
  });

  it("starts again at the present when a frozen page draws before it reads what arrived", () => {
    const { clock, step, hide, latest, lateMs } = client();
    step(1200);
    const before = lateMs();
    hide(1500, false);
    step(2, false);
    expect(((clock.renderTick() ?? 0) - latest()) * TICK_MS).toBeCloseTo(MAX_AHEAD_MS, 6);
    // the snapshots were read late, but the link brought them in time: the wait is what it was
    step(2);
    expect(lateMs()).toBeLessThan(before + 25);
    step(60);
    expect(atShortest(clock.waitMs())).toBe(true);
  });

  it("anchors the timeline again on the next snapshot after a hello from the same server", () => {
    const { clock, step, drop } = client();
    clock.followServer("one");
    step(600);
    // a 3 s outage, then the same server's hello
    step(180, false);
    drop();
    clock.followServer("one");
    // nothing renders until a snapshot anchors the timeline again
    expect(clock.renderTick()).toBeNull();
    step(3, false);
    expect(clock.renderTick()).toBeNull();
    drop();
    step(4);
    // then from the fixed wait, back to the shortest one: the outage was no delay
    expect(clock.waitMs()).toBeGreaterThan(PLAYBACK_START_MS - 5);
    step(300);
    expect(atShortest(clock.waitMs())).toBe(true);
    clock.followServer("two");
    expect(clock.renderTick()).toBeNull();
  });

  it("keeps what it learned of the link through the same server's hello, and forgets it on another's", () => {
    // a stall a second, which a client that starts over hasn't seen yet
    let sent = 0;
    const { clock, step } = client({ trip: () => (sent++ % 40 === 0 ? 160 : 40) });
    clock.followServer("one");
    step(1200);
    expect(clock.waitMs()).toBeGreaterThan(110);
    clock.followServer("one");
    step(30);
    expect(clock.waitMs()).toBeGreaterThan(110);
    clock.followServer("two");
    step(30);
    expect(clock.waitMs()).toBeLessThan(110);
  });

  it("stays at the fixed wait when snapshots carry no send time", () => {
    const { clock, step } = client({ stamped: false });
    step(1200);
    expect(clock.waitMs()).toBeGreaterThan(PLAYBACK_START_MS - 10);
    expect(clock.waitMs()).toBeLessThan(PLAYBACK_START_MS + 10);
  });
});
