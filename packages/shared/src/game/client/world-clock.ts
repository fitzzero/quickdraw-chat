/**
 * WorldClock: which moment of the server's world a client shows.
 *
 * Every snapshot says when the server sent it (`WorldSnapshot.t`). The
 * difference to its arrival is the trip plus the offset between the two
 * clocks, so the smallest one of the last WINDOW_S belongs to the fastest
 * trip, which jitter can't move:
 *
 *   delay_i   = clientArrival_i − serverSend_i
 *   minDelay  = the smallest of the last WINDOW_S
 *   tickNow   = tick_i + (clientNow − minDelay − t_i) · tickRate / 1000
 *
 * The estimate runs on the client's own clock between snapshots, and a
 * correction moves it by at most SLEW_MS_PER_S, so a route change can't make
 * the world jump. A page that slept (a hidden tab, an app in the background)
 * comes back further behind than JUMP_BEHIND_MS: it starts again at the
 * present, as soon as it has read the snapshots of the present.
 *
 * Remotes are drawn on a second timeline, a little behind the estimate: as
 * long as this client's link needs (PlaybackDelay), and at most MAX_AHEAD_MS
 * past the newest snapshot. A stall holds it there; afterwards it is at most
 * MAX_BEHIND_MS late and catches up at the warp's pace.
 *
 * Without `t` (older servers) the estimate follows the newest tick, and the
 * wait stays where it starts.
 */

import { MAX_EXTRAPOLATION_S } from "./interpolation.js";
import { PLAYBACK_START_MS, PlaybackDelay } from "./playback-delay.js";

/** Without send times: how fast the estimate moves to the newest tick. */
const CLOCK_TAU_S = 0.3;
/** How far back the fastest snapshot is looked for. */
const WINDOW_S = 4;
/** The most a correction moves the estimate, per second. */
const SLEW_MS_PER_S = 100;
/** An estimate further behind than this jumps to the present: nothing was drawn for a while, the page slept. */
const JUMP_BEHIND_MS = 250;
/** How far the render clock runs past the newest snapshot: as long as a remote moves on at full speed. */
export const MAX_AHEAD_MS = 1000 * MAX_EXTRAPOLATION_S;
/** The most the render clock is behind the estimate once snapshots arrive again. */
export const MAX_BEHIND_MS = 600;

interface DelaySample {
  arrival: number;
  delayMs: number;
}

export class WorldClock {
  /** The server whose world the clock follows (its hello's `serverId`). */
  private serverId: string | null = null;
  private est = 0;
  private latest = 0;
  private hasEst = false;

  private readonly samples: DelaySample[] = [];
  private lastTick = 0;
  private lastSendT = 0;
  private hasTimestamps = false;

  // The render timeline
  private readonly playback = new PlaybackDelay();
  private readonly tickMs: number;
  private render = 0;
  private hasRender = false;
  /** The page slept and drew a frame before it read what arrived: the render clock isn't in its place yet. */
  private resuming = false;
  /** When the last frame was drawn. */
  private lastFrameMs = Infinity;

  constructor(private readonly tickRate: number) {
    this.tickMs = 1000 / tickRate;
  }

  /**
   * Follows the world of the server a hello names. The next snapshot anchors
   * the timeline again, as at the start. The same server (a reconnect) keeps
   * what the wait learned of the link; another one (a restart: a new world,
   * ticks from 0) starts everything over.
   */
  public followServer(serverId: string): void {
    this.forgetTimeline();
    if (serverId === this.serverId) return;
    this.serverId = serverId;
    this.playback.reset();
  }

  /** A snapshot arrived at `arrivalMs`, sent at `sendT` by the server's clock. */
  public observe(tick: number, sendT?: number, arrivalMs?: number): void {
    this.latest = Math.max(this.latest, tick);
    if (!this.hasEst) {
      this.est = tick;
      this.hasEst = true;
    }
    if (sendT === undefined || arrivalMs === undefined) return;

    this.hasTimestamps = true;
    if (tick >= this.lastTick) {
      this.lastTick = tick;
      this.lastSendT = sendT;
    }
    const delayMs = arrivalMs - sendT;
    this.samples.push({ arrival: arrivalMs, delayMs });
    const cutoff = arrivalMs - WINDOW_S * 1000;
    while ((this.samples[0]?.arrival ?? Infinity) < cutoff) this.samples.shift();
    // Read late because the page slept: that says nothing about the link
    if (this.resuming || arrivalMs - this.lastFrameMs > JUMP_BEHIND_MS) return;
    this.playback.observe(arrivalMs, delayMs, this.fastestMs());
  }

  /**
   * A display frame of `deltaS`; `nowMs` is on the clock of `arrivalMs`. The
   * render timeline goes first: its rate follows the wait as it stood
   * between frames, the one the remotes were drawn with.
   */
  public advance(deltaS: number, nowMs: number): void {
    this.lastFrameMs = nowMs;
    if (!this.hasEst) return;
    this.advanceRender(deltaS);
    this.advanceEstimate(deltaS, nowMs);
  }

  /** The tick playback remotes render at: the render timeline (null before a snapshot). */
  public renderTick(): number | null {
    if (!this.hasEst) return null;
    return this.hasRender ? this.render : this.est - PLAYBACK_START_MS / this.tickMs;
  }

  /** The server's tick now, as estimated (null before a snapshot): where remotes at the present render. */
  public estimateTick(): number | null {
    return this.hasEst ? this.est : null;
  }

  /** How long the render timeline waits behind the estimate (null before a snapshot). */
  public waitMs(): number | null {
    const render = this.renderTick();
    return render === null ? null : (this.est - render) * this.tickMs;
  }

  /** The delay of the fastest recent snapshot (Infinity without one). */
  private fastestMs(): number {
    let fastest = Infinity;
    for (const sample of this.samples) fastest = Math.min(fastest, sample.delayMs);
    return fastest;
  }

  private targetMs(): number {
    return this.hasTimestamps ? this.playback.targetMs(this.fastestMs()) : PLAYBACK_START_MS;
  }

  private advanceEstimate(deltaS: number, nowMs: number): void {
    this.est += deltaS * this.tickRate;
    if (!this.hasTimestamps) {
      const k = 1 - Math.exp(-deltaS / CLOCK_TAU_S);
      this.est += (this.latest - this.est) * k;
      return;
    }
    const behindMs =
      nowMs - this.fastestMs() - this.lastSendT - (this.est - this.lastTick) * this.tickMs;
    if (behindMs > JUMP_BEHIND_MS) {
      this.est += behindMs / this.tickMs;
      this.resume();
      return;
    }
    const most = SLEW_MS_PER_S * deltaS;
    this.est += Math.max(-most, Math.min(most, behindMs)) / this.tickMs;
  }

  private advanceRender(deltaS: number): void {
    if (!this.hasRender) {
      this.renderAt(this.est - PLAYBACK_START_MS / this.tickMs);
      return;
    }
    if (this.resuming) {
      this.resume();
      return;
    }
    const waitMs = (this.est - this.render) * this.tickMs;
    const rate = this.playback.rate(waitMs, this.targetMs());
    this.renderAt(this.render + deltaS * this.tickRate * rate);
  }

  /** After a sleep: straight to the wait the link needs. The newest snapshot holds it until the page has read on. */
  private resume(): void {
    const tick = this.est - this.targetMs() / this.tickMs;
    this.renderAt(tick);
    this.resuming = this.render < tick;
  }

  /** Moves the render clock to `tick`, within its bounds. Through a stall the one ahead wins, and holds it. */
  private renderAt(tick: number): void {
    this.hasRender = true;
    this.render = Math.min(
      Math.max(tick, this.est - MAX_BEHIND_MS / this.tickMs),
      this.latest + MAX_AHEAD_MS / this.tickMs,
    );
  }

  /** Forgets the timeline: the next snapshot anchors it again. */
  private forgetTimeline(): void {
    this.est = 0;
    this.latest = 0;
    this.hasEst = false;
    this.samples.length = 0;
    this.lastTick = 0;
    this.lastSendT = 0;
    this.hasTimestamps = false;
    this.render = 0;
    this.hasRender = false;
    this.resuming = false;
  }
}
