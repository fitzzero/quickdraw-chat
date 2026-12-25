import { describe, expect, it } from "vitest";
import { compareScorecards } from "../compare.js";
import { getScenario } from "../scenarios.js";
import { printSummary } from "../scorecard.js";
import type { ClientTrace, Scorecard, ServerTrace } from "../types.js";
import { aggregateScorecards, computeScorecard, headlineMetrics } from "./index.js";

const TICK_MS = 25;
const FRAME_MS = 1000 / 60;
const START = 10_000;
const DURATION_MS = 20_000;
/** px/s: a boost from 5 s to 6 s. */
const speedAt = (ms: number): number => (ms >= 5000 && ms < 6000 ? 320 : 180);

/** Where the other snake is at `t`: straight on, with a turn of 0.6 rad every two seconds, left and right. */
function otherAt(t: number): { x: number; y: number } {
  let at = { x: 0, y: 0 };
  let heading = 0;
  for (let ms = 0; ms < t; ms += 5) {
    const inTurn = ms % 2000 < 150;
    const way = Math.floor(ms / 2000) % 2 === 0 ? 1 : -1;
    if (inTurn) heading += way * 4 * 0.005;
    at = {
      x: at.x + Math.cos(heading) * speedAt(ms) * 0.005,
      y: at.y + Math.sin(heading) * speedAt(ms) * 0.005,
    };
  }
  return at;
}
const path = Array.from({ length: (DURATION_MS + 1000) / 5 }, (_, i) => otherAt(i * 5));
const pathAt = (t: number): { x: number; y: number } => {
  const i = Math.max(0, Math.min(path.length - 2, Math.floor(t / 5)));
  const a = path[i] ?? { x: 0, y: 0 };
  const b = path[i + 1] ?? a;
  const alpha = t / 5 - i;
  return { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha };
};

const server: ServerTrace = {
  ticks: Array.from({ length: DURATION_MS / TICK_MS }, (_, i) => ({
    tick: i + 1,
    tWall: START + i * TICK_MS,
    tickDurMs: 0.1,
    snapshotBytes: 100,
    players: [
      { id: "me", x: 500 + i, y: 0 },
      { id: "other", ...pathAt(i * TICK_MS) },
    ],
    inputs: [],
  })),
  deaths: [],
};

/** A client that draws the other snake `lagMs` late with a jolt of `joltPx` every tenth frame, and its own with one of 3 px. */
function client(lagMs: number, joltPx = 0): ClientTrace {
  return {
    clientId: "bot-a",
    kind: "bot",
    playerId: "me",
    frames: Array.from({ length: Math.floor(DURATION_MS / FRAME_MS) }, (_, i) => {
      const ms = i * FRAME_MS;
      const jolt = i % 10 === 0 ? 1 : 0;
      const other = pathAt(Math.max(0, ms - lagMs));
      return {
        tWall: START + ms,
        entities: {
          me: { x: 500 + ms / TICK_MS + 3 * jolt, y: 0 },
          other: { x: other.x + joltPx * jolt, y: other.y },
        },
      };
    }),
    snapshots: [],
    corrections: [],
    inputs: [],
  };
}

function card(lagMs: number, joltPx = 0, warmupMs = 1000): Scorecard {
  return computeScorecard(
    { server, clients: [client(lagMs, joltPx)] },
    { ...getScenario("control-0ms"), warmupMs },
    { tier: 1, gitCommit: "abc", branch: "test" },
  );
}

describe("a client's report on the other snakes", () => {
  it("says how late it shows them and their turns, and leaves its own snake out", () => {
    const { remotes, smoothness } = card(60).clients["bot-a"] ?? {};
    expect(remotes?.lagMs).toBe(60);
    expect(remotes?.shapeErrorP95Px).toBeLessThan(0.5);
    expect(remotes?.turnLagMs.n).toBeGreaterThan(5);
    expect(remotes?.turnLagMs.p50).toBeGreaterThan(56);
    expect(remotes?.turnLagMs.p50).toBeLessThan(64);
    // the jolts are its own snake's
    expect(remotes?.jerkRms).toBeLessThan((smoothness?.jerkRms ?? 0) / 10);
  });

  it("takes a boost for the other snake's own, and a jolt for the client's drawing", () => {
    const jerk = (joltPx: number): number =>
      card(60, joltPx).clients["bot-a"]?.remotes?.jerkRms ?? 0;
    // the boost alone would be 200 and more
    expect(jerk(0)).toBeLessThan(20);
    expect(jerk(0.5)).toBeGreaterThan(200);
  });

  it("is missing for a client that saw no other snake", () => {
    const alone = client(0);
    const only = alone.frames.map((f) => ({
      ...f,
      entities: { me: f.entities["me"] ?? { x: 0, y: 0 } },
    }));
    const { clients } = computeScorecard(
      { server, clients: [{ ...alone, frames: only }] },
      { ...getScenario("control-0ms"), warmupMs: 1000 },
      { tier: 1, gitCommit: "abc", branch: "test" },
    );
    expect(clients["bot-a"]).not.toHaveProperty("remotes");
  });

  it("has no turn lag in a run without a turn, not one of 0 ms", () => {
    // the last turn starts at 18 s
    const straight = card(60, 0, 18_500);
    expect(straight.clients["bot-a"]?.remotes).toMatchObject({ lagMs: 60, turnLagMs: { n: 0 } });
    expect(headlineMetrics(straight)).toHaveProperty(["remotes.bot-a.lagMs"], 60);
    expect(headlineMetrics(straight)).not.toHaveProperty(["remotes.bot-a.turnLagMs.p50"]);
    expect(printSummary(straight)).toMatch(/bot-a +60 +n\/a +n\/a /);
    // nor does it widen the spread of the runs that had some
    const { runVariance } = aggregateScorecards([card(60), straight]);
    expect(runVariance).toHaveProperty(["remotes.bot-a.turnLagMs.p50"], 0);
  });

  it("is gated per client", () => {
    const verdicts = (baseline: number, candidate: number): Record<string, string> =>
      Object.fromEntries(
        compareScorecards(card(baseline), card(candidate)).comparisons.map((c) => [
          c.metric,
          c.verdict,
        ]),
      );
    expect(verdicts(60, 100)).toMatchObject({
      "remotes.bot-a.lagMs": "fail",
      "remotes.bot-a.turnLagMs.p50": "fail",
      "remotes.bot-a.turnLagMs.p95": "fail",
    });
    expect(verdicts(100, 60)).toMatchObject({
      "remotes.bot-a.lagMs": "improved",
      "remotes.bot-a.turnLagMs.p50": "improved",
    });
    // 5 ms is the lag's own step
    expect(verdicts(60, 65)).toMatchObject({ "remotes.bot-a.lagMs": "ok" });
  });

  it("fails a metric the candidate lost", () => {
    const lost = card(60);
    delete lost.clients["bot-a"]?.remotes;
    const result = compareScorecards(card(60), lost);
    expect(result.failed).toBe(true);
    expect(result.comparisons.find((c) => c.metric === "remotes.bot-a.lagMs")?.verdict).toBe(
      "fail",
    );
  });
});
