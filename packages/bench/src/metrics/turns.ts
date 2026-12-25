/**
 * Turn lag: how much later a client shows another snake's turn. The render
 * lag (divergence.ts) is a whole track's best shift, but a turn is what a
 * player reacts to, and a reckoned track shows it later than the straights
 * around it.
 *
 * A turn is a moment of the server's track where the heading moves one way by
 * TURN_MIN_RAD or more within 150 ms. Its lag is the time until the client's
 * drawn heading crosses the one the server had there.
 */

import type { ClientTrace, ServerTrace, Stats } from "../types.js";
import {
  buildClientTracks,
  buildDiscontinuityMask,
  buildServerTracks,
  computeStats,
  sampleTrack,
  type Track,
} from "./tracks.js";

const HALF_TURN_MS = 75;
const TURN_MIN_RAD = 0.3;
/** Each half of a turn moves the heading by at least this. */
const HALF_MIN_RAD = 0.1;
/** Past the turn rate (4 rad/s, with a margin): a snake sliding along a wall, no turn. */
const TURN_MAX_RAD = 0.75;
/** Turns closer together than this count once. */
const TURN_APART_MS = 200;
const SEARCH_MAX_MS = 450;
const STEP_MS = 10;
const LAG_STEP_MS = 2;

/** The angle in (-π, π]. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Where the track heads at `t`, over 25 ms around it (null: no samples, or it stands still). */
function headingAt(track: Track, t: number): number | null {
  const from = sampleTrack(track, t - 12.5);
  const to = sampleTrack(track, t + 12.5);
  if (!from || !to || Math.hypot(to.x - from.x, to.y - from.y) < 0.5) return null;
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** The way a turn at `t` goes (1 or -1), and the heading there; null when there is no turn. */
function turnAt(track: Track, t: number): { heading: number; way: number } | null {
  const before = headingAt(track, t - HALF_TURN_MS);
  const heading = headingAt(track, t);
  const after = headingAt(track, t + HALF_TURN_MS);
  if (before === null || heading === null || after === null) return null;
  const first = wrap(heading - before);
  const second = wrap(after - heading);
  const total = Math.abs(first + second);
  if (Math.sign(first) !== Math.sign(second) || total < TURN_MIN_RAD || total > TURN_MAX_RAD)
    return null;
  if (Math.min(Math.abs(first), Math.abs(second)) < HALF_MIN_RAD) return null;
  return { heading, way: Math.sign(first) };
}

/** The lag of one turn on a client's track; null when it wasn't behind, or never got there. */
function lagOf(track: Track, t: number, turn: { heading: number; way: number }): number | null {
  const ahead = (at: number): number | null => {
    const drawn = headingAt(track, at);
    return drawn === null ? null : wrap(drawn - turn.heading) * turn.way;
  };
  const start = ahead(t);
  if (start === null || start >= 0) return null;
  for (let lag = LAG_STEP_MS; lag <= SEARCH_MAX_MS; lag += LAG_STEP_MS) {
    const now = ahead(t + lag);
    if (now !== null && now >= 0 && now < 1.2) return lag;
  }
  return null;
}

/** The turn lags (ms) of every other snake a client drew. */
export function computeTurnLag(
  client: ClientTrace,
  server: ServerTrace,
  windowStart: number,
  windowEnd: number,
): Stats {
  const masked = buildDiscontinuityMask(server);
  const drawn = buildClientTracks(client);
  const lags: number[] = [];
  for (const [id, truth] of buildServerTracks(server)) {
    const track = drawn.get(id);
    if (id === client.playerId || track === undefined) continue;
    let last = -Infinity;
    for (let t = windowStart; t <= windowEnd - SEARCH_MAX_MS; t += STEP_MS) {
      if (t - last < TURN_APART_MS || masked(id, t)) continue;
      const turn = turnAt(truth, t);
      if (turn === null) continue;
      last = t;
      const lag = lagOf(track, t, turn);
      if (lag !== null) lags.push(lag);
    }
  }
  return computeStats(lags);
}
