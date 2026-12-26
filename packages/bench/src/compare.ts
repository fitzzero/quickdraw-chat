/**
 * Scorecard comparison — the keep/discard gate for netcode R&D.
 *
 * All headline metrics are lower-is-better. A delta counts as a regression
 * only when it exceeds BOTH the relative threshold and an absolute floor
 * (so a 0.2px change on a 1px base never fails a build), and it is reported
 * as within-noise when the delta is smaller than the measured run-to-run
 * spread of either card.
 */

import type { Scorecard } from "./types.js";
import { headlineMetrics } from "./metrics/index.js";

export interface CompareThresholds {
  /** relative worsening (fraction, e.g. 0.15) that fails */
  failPct: number;
  /** relative worsening that warns */
  warnPct: number;
  /** absolute per-metric floors below which deltas are ignored */
  absoluteFloor: Record<string, number>;
}

/** A client's metric is looked up without its name: `remotes.bot-a.lagMs` as `remotes.*.lagMs`. */
const anyClient = (metric: string): string => metric.replace(/^remotes\.[^.]+\./, "remotes.*.");

export const DEFAULT_THRESHOLDS: CompareThresholds = {
  failPct: 0.15,
  warnPct: 0.05,
  absoluteFloor: {
    "divergence.remoteVsRemotePx.p95": 0.5,
    "divergence.remoteVsRemotePx.p50": 0.5,
    "divergence.ownVsRemotePx.p95": 2,
    "smoothness.teleportsPerMin": 0.2,
    "smoothness.jerkRms": 25,
    "smoothness.hardSnapsPerMin": 0.2,
    "packet.gapRate": 0.005,
    "packet.inputAckRttMs.p95": 3,
    "fidelity.shapeErrorPx.p95": 0.5,
    "fidelity.renderLatencyMs": 5,
    "server.tickDurMs.p95": 0.05,
    // The browser tier's frame-time tails: a millisecond is the noise floor
    // (rAF stamps are finer, the pacing is not)
    "tier2.frameTimeMs.p95": 1,
    "tier2.frameTimeMs.p99": 1,
    // A client's queue holds 0 or 1 frames by the phase it connected at; a
    // ratchet toward the cap grows by more
    "server.inputQueue.depthP95": 1,
    // Most corrections of 8 px or more come from a snake that eats while it
    // boosts at its shortest (HYPOTHESES.md #12), which depends on its path:
    // one a minute more on one client says nothing about the netcode
    "smoothness.stepCorrectionsPerMin": 1,
    // Per client, the other snakes alone: the lag is searched in 5 ms steps
    "remotes.*.lagMs": 5,
    "remotes.*.shapeErrorPx.p95": 0.5,
    "remotes.*.jerkRms": 25,
    "remotes.*.turnLagMs.p50": 5,
    "remotes.*.turnLagMs.p95": 10,
  },
};

export type Verdict = "ok" | "improved" | "within-noise" | "warn" | "fail";

/**
 * Headline metrics that must be 0 in every run (judged on the worst one):
 * any other value fails, whatever the baseline and the run spread. A food
 * mismatch is a change a client lost; a step/ack mismatch is a movement step
 * the client's replay did not predict (a jolt of 4.5 px on its snake, or 8
 * when it boosts). In the browser tier, a long task is a main-thread stall
 * the player felt, a geometry build within the window is per-frame geometry
 * (the renderer rule: per-frame work is transform updates only), and a pause
 * is a second without a frame.
 */
const MUST_BE_ZERO: readonly string[] = [
  "food.mismatchAtEnd",
  "server.inputQueue.stepAckMismatchPerMin",
  "tier2.longTasksPerMin",
  "tier2.geometryBuildsPerMin",
  "tier2.pausesPerMin",
];

export interface MetricComparison {
  metric: string;
  baseline: number;
  candidate: number;
  deltaAbs: number;
  deltaPct: number | null;
  verdict: Verdict;
}

export interface CompareResult {
  scenario: string;
  comparisons: MetricComparison[];
  failed: boolean;
}

/** The verdict on one metric's delta (`deltaPct` null: a zero baseline). */
export function judge(
  deltaAbs: number,
  deltaPct: number | null,
  floor: number,
  noise: number,
  thresholds: CompareThresholds,
): Verdict {
  if (Number.isNaN(deltaAbs)) return "fail";
  if (Math.abs(deltaAbs) <= floor) return "ok";
  if (Math.abs(deltaAbs) <= noise) return "within-noise";
  if (deltaAbs < 0) return "improved";
  // From zero, any growth past the floor is a regression (a first teleport, a queue that grows)
  if (deltaPct === null) return "fail";
  if (deltaPct > thresholds.failPct) return "fail";
  if (deltaPct > thresholds.warnPct) return "warn";
  return "ok";
}

/**
 * The verdict on a must-be-zero metric, from the candidate's worst run (an
 * aggregated card's `runWorst`, or a single run's value). A missing value
 * (or NaN, a run without the metric) fails too: the harness lost it.
 */
export function judgeZero(worst: number | null | undefined): Verdict {
  return worst === 0 ? "ok" : "fail";
}

/**
 * The must-be-zero metrics, judged on the candidate alone, once either card
 * carries them (a baseline made before one does not).
 */
function zeroComparisons(
  base: Record<string, number>,
  cand: Record<string, number>,
  candidate: Scorecard,
): MetricComparison[] {
  return MUST_BE_ZERO.filter((metric) => metric in base || metric in cand).map((metric) => {
    const worst = candidate.runWorst ? candidate.runWorst[metric] : cand[metric];
    const baseValue = base[metric] ?? 0;
    const candValue = worst ?? Number.NaN;
    return {
      metric,
      baseline: baseValue,
      candidate: candValue,
      deltaAbs: candValue - baseValue,
      deltaPct: null,
      verdict: judgeZero(worst),
    };
  });
}

export function compareScorecards(
  baseline: Scorecard,
  candidate: Scorecard,
  thresholds: CompareThresholds = DEFAULT_THRESHOLDS,
): CompareResult {
  if (baseline.scenario !== candidate.scenario) {
    throw new Error(
      `scenario mismatch: baseline is "${baseline.scenario}", candidate is "${candidate.scenario}"`,
    );
  }
  // The tiers measure different things (a browser card carries metrics a
  // bot card cannot, which the zero gate would then fail as lost)
  if (baseline.tier !== candidate.tier) {
    throw new Error(
      `tier mismatch: baseline is tier ${baseline.tier}, candidate is tier ${candidate.tier}; compare cards of one tier`,
    );
  }

  const base = headlineMetrics(baseline);
  const cand = headlineMetrics(candidate);
  const comparisons: MetricComparison[] = [];

  for (const [metric, baseValue] of Object.entries(base)) {
    if (MUST_BE_ZERO.includes(metric)) continue;
    // a metric only the baseline has: the harness lost it, which is no improvement
    const candValue = cand[metric] ?? Number.NaN;
    const deltaAbs = candValue - baseValue;
    const deltaPct = baseValue === 0 ? null : deltaAbs / baseValue;
    const noise = Math.max(
      baseline.runVariance?.[metric] ?? 0,
      candidate.runVariance?.[metric] ?? 0,
    );
    const verdict = judge(
      deltaAbs,
      deltaPct,
      thresholds.absoluteFloor[anyClient(metric)] ?? 0,
      noise,
      thresholds,
    );
    comparisons.push({
      metric,
      baseline: baseValue,
      candidate: candValue,
      deltaAbs,
      deltaPct,
      verdict,
    });
  }

  comparisons.push(...zeroComparisons(base, cand, candidate));

  return {
    scenario: baseline.scenario,
    comparisons,
    failed: comparisons.some((c) => c.verdict === "fail"),
  };
}

const BADGES: Record<Verdict, string> = {
  ok: "  ·",
  improved: "  ✓",
  "within-noise": "  ~",
  warn: "  ⚠",
  fail: "  ✗",
};

export function printComparison(result: CompareResult): string {
  const lines: string[] = [];
  lines.push(`━━ compare: ${result.scenario}`);
  lines.push(
    `   ${"metric".padEnd(36)} ${"baseline".padStart(10)} ${"candidate".padStart(10)} ${"Δ%".padStart(8)}`,
  );
  for (const c of result.comparisons) {
    const pct = c.deltaPct === null ? "  n/a" : `${(c.deltaPct * 100).toFixed(1)}%`;
    lines.push(
      `${BADGES[c.verdict]} ${c.metric.padEnd(36)} ${c.baseline.toFixed(2).padStart(10)} ` +
        `${c.candidate.toFixed(2).padStart(10)} ${pct.padStart(8)}  ${c.verdict === "ok" ? "" : c.verdict}`,
    );
  }
  lines.push(result.failed ? "   RESULT: FAIL" : "   RESULT: PASS");
  return lines.join("\n");
}
