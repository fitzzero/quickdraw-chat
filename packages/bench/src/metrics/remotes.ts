/**
 * What a client shows of the other snakes, its own left out: how late, how
 * true to their path, how smoothly, and how late it shows a turn. The
 * headline metrics average a client's own snake with the others and every
 * client with the rest, so a change of the remotes' clock on one bad link
 * hardly moves them; these are gated per client.
 */

import type { ClientReport, ClientTrace, RemotesReport, Scorecard, ServerTrace } from "../types.js";
import { computeMotion } from "./smoothness.js";
import { buildSpeedChangeMask } from "./tracks.js";
import { computeTurnLag } from "./turns.js";

/** The other snakes' report, from their fidelity (keyed by entity id): no field when the client saw none. */
export function computeRemotes(
  client: ClientTrace,
  server: ServerTrace,
  windowStart: number,
  windowEnd: number,
  perEntity: ClientReport["perEntity"],
): Pick<ClientReport, "remotes"> {
  const others = Object.entries(perEntity)
    .filter(([id]) => id !== client.playerId)
    .map(([, entity]) => entity);
  if (others.length === 0) return {};
  const changesSpeed = buildSpeedChangeMask(server);
  const steady = computeMotion(
    client,
    server,
    windowStart,
    windowEnd,
    (id, t) => id === client.playerId || changesSpeed(id, t),
  );
  const remotes: RemotesReport = {
    lagMs: Math.max(...others.map((entity) => entity.renderLatencyMs)),
    shapeErrorP95Px: Math.max(...others.map((entity) => entity.shapeErrorPx.p95)),
    jerkRms: steady.jerkRms,
    turnLagMs: computeTurnLag(client, server, windowStart, windowEnd),
  };
  return { remotes };
}

/** Headline keys, `remotes.<client>.<metric>`, for every client that saw others. */
export function remotesMetrics(card: Scorecard): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const [id, { remotes }] of Object.entries(card.clients)) {
    if (remotes === undefined) continue;
    metrics[`remotes.${id}.lagMs`] = remotes.lagMs;
    metrics[`remotes.${id}.shapeErrorPx.p95`] = remotes.shapeErrorP95Px;
    metrics[`remotes.${id}.jerkRms`] = remotes.jerkRms;
    // a run without a turn has no turn lag, not one of 0 ms
    if (remotes.turnLagMs.n === 0) continue;
    metrics[`remotes.${id}.turnLagMs.p50`] = remotes.turnLagMs.p50;
    metrics[`remotes.${id}.turnLagMs.p95`] = remotes.turnLagMs.p95;
  }
  return metrics;
}
