/**
 * Track utilities — turn raw traces into time-indexed per-entity position
 * tracks that can be sampled at arbitrary wall times, plus the validity
 * masking that keeps legitimate discontinuities (death, respawn, join) out
 * of the desync/smoothness numbers.
 */

import type { ClientTrace, ServerTrace, Stats } from "../types.js";

export interface Track {
  t: number[];
  x: number[];
  y: number[];
}

/** Max ms between bracketing samples for an interpolated read to count. */
const MAX_SAMPLE_GAP_MS = 100;
/** Mask window around a death/appearance (asymmetric: interp delay renders late). */
const MASK_BEFORE_MS = 250;
const MASK_AFTER_MS = 700;
/** A snake's speed changed when it moved this much faster or slower than the tick before (a boost is 140). */
const SPEED_CHANGE_PX_PER_S = 60;
/** Metric grid frequency. */
export const GRID_HZ = 60;

export function computeStats(values: number[]): Stats {
  if (values.length === 0) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    mean: sum / sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

export function buildClientTracks(trace: ClientTrace): Map<string, Track> {
  const tracks = new Map<string, Track>();
  for (const frame of trace.frames) {
    for (const [id, pos] of Object.entries(frame.entities)) {
      let track = tracks.get(id);
      if (!track) tracks.set(id, (track = { t: [], x: [], y: [] }));
      track.t.push(frame.tWall);
      track.x.push(pos.x);
      track.y.push(pos.y);
    }
  }
  return tracks;
}

export function buildServerTracks(trace: ServerTrace): Map<string, Track> {
  const tracks = new Map<string, Track>();
  for (const tick of trace.ticks) {
    for (const p of tick.players) {
      let track = tracks.get(p.id);
      if (!track) tracks.set(p.id, (track = { t: [], x: [], y: [] }));
      track.t.push(tick.tWall);
      track.x.push(p.x);
      track.y.push(p.y);
    }
  }
  return tracks;
}

/**
 * Linear-interpolated read at wall time `t`, or null when out of range or
 * the bracketing samples are further apart than `maxGapMs` (entity absent).
 */
/** Last index with t[i] <= t (track times are sorted ascending). */
function lowerBound(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((times[mid] ?? Infinity) <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

export function sampleTrack(
  track: Track,
  t: number,
  maxGapMs = MAX_SAMPLE_GAP_MS,
): { x: number; y: number } | null {
  const n = track.t.length;
  const first = track.t[0];
  const last = track.t[n - 1];
  if (n < 2 || first === undefined || last === undefined || t < first || t > last) return null;

  const i = Math.min(lowerBound(track.t, t), n - 2);
  const t0 = track.t[i] ?? 0;
  const t1 = track.t[i + 1] ?? 0;
  if (t1 - t0 > maxGapMs) return null;
  const alpha = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  return {
    x: lerp(track.x[i] ?? 0, track.x[i + 1] ?? 0, alpha),
    y: lerp(track.y[i] ?? 0, track.y[i + 1] ?? 0, alpha),
  };
}

/** Moments of an entity, and whether a time falls near one. */
class MomentMask {
  private readonly moments = new Map<string, number[]>();

  public add(id: string, t: number): void {
    const list = this.moments.get(id);
    if (list) list.push(t);
    else this.moments.set(id, [t]);
  }

  public covers(id: string, t: number): boolean {
    const list = this.moments.get(id) ?? [];
    return list.some((at) => t >= at - MASK_BEFORE_MS && t <= at + MASK_AFTER_MS);
  }
}

/**
 * Per-entity discontinuity mask: true when `t` falls near a death or a
 * (re)appearance of the entity in the authoritative record.
 */
export function buildDiscontinuityMask(server: ServerTrace): (id: string, t: number) => boolean {
  const mask = new MomentMask();

  for (const death of server.deaths) mask.add(death.id, death.tWall);

  let previous = new Set<string>();
  for (const tick of server.ticks) {
    const current = new Set<string>();
    for (const p of tick.players) {
      current.add(p.id);
      // First tick an id is present after absence = appearance/respawn
      if (!previous.has(p.id)) mask.add(p.id, tick.tWall);
    }
    previous = current;
  }

  return (id, t) => mask.covers(id, t);
}

/**
 * Per-entity mask of the moments its speed changes on the server: a boost
 * starts or stops, a backlog of input is caught up. The change is the
 * world's, not the client's drawing of it.
 */
export function buildSpeedChangeMask(server: ServerTrace): (id: string, t: number) => boolean {
  const mask = new MomentMask();
  const first = server.ticks.at(0);
  const last = server.ticks.at(-1);
  if (first === undefined || last === undefined || last.tick === first.tick) return () => false;
  const tickS = (last.tWall - first.tWall) / (last.tick - first.tick) / 1000;

  const before = new Map<string, { tick: number; x: number; y: number; speed?: number }>();
  for (const { tick, tWall, players } of server.ticks) {
    for (const { id, x, y } of players) {
      const prev = before.get(id);
      const speed = prev && Math.hypot(x - prev.x, y - prev.y) / ((tick - prev.tick) * tickS);
      if (Math.abs((speed ?? 0) - (prev?.speed ?? speed ?? 0)) > SPEED_CHANGE_PX_PER_S) {
        mask.add(id, tWall);
      }
      before.set(id, { tick, x, y, ...(speed === undefined ? {} : { speed }) });
    }
  }
  return (id, t) => mask.covers(id, t);
}
