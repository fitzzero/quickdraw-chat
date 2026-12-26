/**
 * Scorecard persistence + the human-readable summary table.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { PartyFairness, Scorecard } from "./types.js";

export function saveScorecard(card: Scorecard, resultsDir: string): string {
  const stamp = card.createdAt.replace(/[:.]/g, "-");
  const label = card.label !== undefined && card.label !== "" ? `-${card.label}` : "";
  const file = join(
    resultsDir,
    card.scenario,
    `${stamp}-${card.gitCommit.slice(0, 7)}${label}.json`,
  );
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
  return file;
}

export function loadScorecard(path: string): Scorecard {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a saved card, gated by its schemaVersion below: cards made before a field existed lack it, which the readers guard field by field, so a full check would refuse the baselines
  const card = JSON.parse(readFileSync(path, "utf8")) as Scorecard;
  if (card.schemaVersion !== 1 && card.schemaVersion !== 2) {
    throw new Error(`unsupported scorecard schemaVersion ${String(card.schemaVersion)}: ${path}`);
  }
  return card;
}

const num = (v: number, digits = 1): string => v.toFixed(digits);

/** A value no client measured (NaN, or null once saved) is n/a. */
const measured = (v: number | null, digits = 1): string =>
  v === null || !Number.isFinite(v) ? "n/a" : num(v, digits);

/** A party scenario's fairness line. */
function partyLine({
  host,
  inputAckRttP50: rtt,
  predictionErrorP95: error,
}: PartyFairness): string {
  return (
    `  Party fairness (${host}, the host's own user, against the other players' median): ` +
    `ackRTT p50 ${measured(rtt.host, 0)} vs ${measured(rtt.peers, 0)} ms, ` +
    `prediction error p95 ${measured(error.host)} vs ${measured(error.peers)} px`
  );
}

/** The browser tier's line: the frame-time tails, the stalls and the builds, the backend, the work per frame. */
function tier2Line(tier2: NonNullable<Scorecard["tier2"]>): string {
  const frame = tier2.frameTimeMs;
  // a card made before a field existed holds no value for it
  const held = (value: number | undefined, digits = 2): string => measured(value ?? null, digits);
  const work = tier2.frameWorkMs;
  return (
    `  Tier 2 (${tier2.backend ?? "unknown"}): frame time p50 ${num(frame.p50)} / p95 ${num(frame.p95)} / ` +
    `p99 ${held(frame.p99, 1)} ms, fps p50 ${num(tier2.fps.p50, 0)}, ` +
    `long tasks ${held(tier2.longTasksPerMin)}/min, geometry builds ${held(tier2.geometryBuildsPerMin)}/min, ` +
    `pauses ${held(tier2.pausesPerMin)}/min, ` +
    `draw calls p50 ${tier2.drawCalls === undefined || tier2.drawCalls.n === 0 ? "n/a" : num(tier2.drawCalls.p50, 0)}, ` +
    // each half second's p99: the median half second, and the worst
    `frame work p99 ${work === undefined || work.n === 0 ? "n/a" : `${num(work.p50, 2)} ms (worst half second ${num(work.max, 2)})`}`
  );
}

export function printSummary(card: Scorecard): string {
  const lines: string[] = [];
  const push = (s: string) => lines.push(s);

  push(
    `━━ ${card.scenario}  (tier ${card.tier}, ${card.runs} run${card.runs > 1 ? "s" : ""}, ` +
      `${Math.round(card.durationMs / 1000)}s, ${card.gitCommit.slice(0, 7)}@${card.branch})`,
  );
  push("");
  push("  Divergence (px)            p50      p95      max");
  const d = card.divergence;
  push(
    `    remote vs remote      ${pad(num(d.remoteVsRemotePx.p50))} ${pad(num(d.remoteVsRemotePx.p95))} ${pad(num(d.remoteVsRemotePx.max))}`,
  );
  push(
    `    own vs remote         ${pad(num(d.ownVsRemotePx.p50))} ${pad(num(d.ownVsRemotePx.p95))} ${pad(num(d.ownVsRemotePx.max))}`,
  );
  push("");
  push(
    "  Client                 tele/min  jerkRMS  snaps/min  gap%   ackRTT p95  interArr p95  fps  stepCorr/min",
  );
  for (const [id, c] of Object.entries(card.clients)) {
    push(
      `    ${id.padEnd(20)} ${pad(num(c.smoothness.teleportsPerMin))} ${pad(num(c.smoothness.jerkRms, 0))} ` +
        `${pad(num(c.smoothness.hardSnapsPerMin))} ${pad(num(c.packet.gapRate * 100, 2))} ` +
        `${pad(num(c.packet.inputAckRttMs.p95, 0))} ${pad(num(c.packet.interArrivalMs.p95, 0))} ` +
        `${pad(num(c.effectiveFps, 0))} ${pad(measured(c.smoothness.stepCorrectionsPerMin ?? null))}`,
    );
  }
  push("");
  push("  Fidelity per entity (client → entity: renderLatency ms / shapeErr p95 px)");
  for (const [id, c] of Object.entries(card.clients)) {
    for (const [entityId, e] of Object.entries(c.perEntity)) {
      const own = entityId === id || entityId.length > 12 ? "" : "";
      push(
        `    ${id} → ${entityId.slice(0, 12).padEnd(12)}${own}  ${pad(num(e.renderLatencyMs, 0))} / ${num(e.shapeErrorPx.p95)}`,
      );
    }
    for (const line of ownLines(id, c)) push(line);
  }
  for (const line of remotesLines(card)) push(line);
  push("");
  push(
    `  Server: tick p95 ${num(card.server.tickDurMs.p95, 2)}ms, ` +
      `snapshot p95 ${num(card.server.snapshotBytes.p95, 0)}B, ` +
      `rate ${num(card.server.effectiveTickRate, 2)}Hz`,
  );
  const queue = card.server.inputQueue;
  if (queue) {
    push(
      `  Input queue: depth p95 ${num(queue.depthP95, 0)}, starved ${num(queue.starvedRate * 100, 2)}%, ` +
        `multi-step ${num(queue.multiStepRate * 100, 2)}%, depth trend ${num(queue.depthTrend, 2)}, ` +
        `step/ack mismatch ${measured(queue.stepAckMismatchPerMin ?? null, 2)}/min`,
    );
  }
  if (card.tier2) push(tier2Line(card.tier2));
  if (card.party) push(partyLine(card.party));
  if (card.runVariance) {
    const worst = Object.entries(card.runVariance)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    push(
      `  Run spread (max−min over ${card.runs} runs): ` +
        worst.map(([k, v]) => `${k}=${num(v, 2)}`).join(", "),
    );
  }
  return lines.join("\n");
}

/** What each client shows of the others, its own snake left out; nothing on a card from before it. */
function remotesLines(card: Scorecard): string[] {
  const rows = Object.entries(card.clients).flatMap(([id, { remotes }]) => {
    if (remotes === undefined) return [];
    const { n, p50, p95 } = remotes.turnLagMs;
    // a run without a turn has no turn lag, not one of 0 ms
    const turn = (lagMs: number): string => pad(measured(n === 0 ? null : lagMs, 0));
    return [
      `    ${id.padEnd(20)} ${pad(num(remotes.lagMs, 0))} ${turn(p50)} ${turn(p95)} ` +
        `${pad(num(remotes.shapeErrorP95Px, 2))} ${pad(num(remotes.jerkRms, 0))}`,
    ];
  });
  if (rows.length === 0) return rows;
  return ["", "  The other snakes         lag ms turn p50 turn p95 shape p95  jerkRMS", ...rows];
}

/** A client's lines about its own snake: prediction, input phase, food. */
function ownLines(id: string, c: Scorecard["clients"][string]): string[] {
  const lines: string[] = [];
  if (c.predictionErrorPx) {
    lines.push(`    ${id} local prediction error p95: ${num(c.predictionErrorPx.p95)} px`);
  }
  if (c.inputQueue) {
    lines.push(
      `    ${id} input phase: starved ${num(c.inputQueue.starvedRate * 100, 2)}%, ` +
        `${measured(c.inputQueue.nudgesPerMin ?? null)} nudges/min`,
    );
  }
  if (c.foodMismatchAtEnd !== undefined) {
    lines.push(
      `    ${id} food at the end: ${num(c.foodMismatchAtEnd, 0)} differing from the server's, ` +
        `${num(c.foodResyncs ?? 0, 0)} keyframes asked for`,
    );
  }
  return lines;
}

function pad(s: string, width = 8): string {
  return s.padStart(width);
}
