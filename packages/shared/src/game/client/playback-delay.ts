/**
 * PlaybackDelay: how long a client waits before it shows a moment of the
 * world, behind its fastest snapshots. As little as its own link allows.
 *
 * Each snapshot says when the server sent it, so its delay (arrival minus
 * send) is known. The wait covers PLAYBACK_SHARE of the last
 * PLAYBACK_MEMORY_MS: that share of the snapshots is there in time. On an
 * even link that is next to nothing; a link that stalls every few seconds
 * keeps a wait that hides the stalls.
 *
 * It looks at the delays, not at the gaps between arrivals: at 40 snapshots
 * a second one long gap stands among twice as many short ones, so an average
 * of the gaps would wait less for the same stall than at 20.
 *
 * The share is taken twice, and the shorter wait counts. The delays
 * themselves are right at once when the route gets slower, but remember a
 * slow route for the whole memory. What each snapshot took over the fastest
 * one of its own moment is right at once when the route gets faster, but
 * takes a slower route for jitter.
 *
 * The render clock never jumps to a new wait: WorldClock runs it 5% fast or
 * slow until it is there (`rate`), so 50 ms of change take a second.
 */

import { RecentDelays } from "./recent-delays.js";

/** The share of the snapshots that are there when they're needed. */
const PLAYBACK_SHARE = 0.98;
/** How long a snapshot's delay counts. */
export const PLAYBACK_MEMORY_MS = 20_000;
/** The shortest and the longest wait. */
export const PLAYBACK_MIN_MS = 12;
export const PLAYBACK_MAX_MS = 175;
/** The wait before the link is known (and when snapshots don't say when they were sent). */
export const PLAYBACK_START_MS = 125;
/** How much faster or slower than real time the render clock runs to reach the wait. */
export const PLAYBACK_WARP = 0.05;
/** The render clock leaves a wait alone that is within this of the target. */
export const PLAYBACK_DEAD_BAND_MS = 5;

export class PlaybackDelay {
  private readonly delays = new RecentDelays(PLAYBACK_MEMORY_MS);
  private readonly overFastest = new RecentDelays(PLAYBACK_MEMORY_MS);
  /** 1 while the render clock runs fast, -1 while it runs slow. */
  private warp = 0;

  /** A snapshot arrived at `arrivalMs`, `delayMs` after it was sent; the fastest recent one took `fastestMs`. */
  public observe(arrivalMs: number, delayMs: number, fastestMs: number): void {
    this.delays.add(arrivalMs, delayMs);
    this.overFastest.add(arrivalMs, delayMs - fastestMs);
  }

  /** The wait to reach, behind a snapshot that took `fastestMs`. */
  public targetMs(fastestMs: number): number {
    const waitMs = Math.min(
      this.delays.within(PLAYBACK_SHARE) - fastestMs,
      this.overFastest.within(PLAYBACK_SHARE),
    );
    if (!Number.isFinite(waitMs)) return PLAYBACK_START_MS;
    return Math.min(Math.max(waitMs, PLAYBACK_MIN_MS), PLAYBACK_MAX_MS);
  }

  /**
   * The render clock's rate while it waits `waitMs` and should wait
   * `targetMs`: once they are further apart than the dead band, the warp
   * until they meet.
   */
  public rate(waitMs: number, targetMs: number): number {
    const lateMs = waitMs - targetMs;
    if (Math.abs(lateMs) > PLAYBACK_DEAD_BAND_MS) this.warp = Math.sign(lateMs);
    else if (lateMs * this.warp <= 0) this.warp = 0;
    return 1 + this.warp * PLAYBACK_WARP;
  }

  /** Forgets the link: another server has another clock. */
  public reset(): void {
    this.delays.clear();
    this.overFastest.clear();
    this.warp = 0;
  }
}
