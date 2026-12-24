/**
 * TCP latency proxy — puts a configurable one-way delay + jitter between a
 * client and the API server, per direction. Works identically for headless
 * socket.io clients and real browsers (CDP throttling can't touch
 * WebSockets, so this is the one impairment mechanism both tiers share).
 *
 * Honesty notes, because TCP cannot lose or reorder application data:
 * - Jitter is FIFO-preserving: a late chunk delays everything behind it
 *   ("clumping"), which is exactly the real-world snapshot-burst pathology.
 * - There is no packet "loss". The `stall` model instead PAUSES reads from
 *   the source socket: what the sender writes meanwhile waits in the socket
 *   buffers and arrives as a burst on release. The server drops a volatile
 *   snapshot for a socket only while 64 frames wait on its connection
 *   (quickdraw 5.1.4), which a stall of a few ticks never reaches:
 *   `packet.gapRate` is 0 for every client of `bursty-3p` in the committed
 *   baseline, measured on 5.1.3, which dropped one whenever a write was in
 *   flight: no gap there means none under 5.1.4's rule.
 * - Delay *samples* are seeded (reproducible); actual chunk timing still
 *   depends on OS scheduling.
 */

import { createServer, createConnection, type Server, type Socket } from "node:net";
import type { DirectionProfile, JitterModel } from "./types.js";
import { deriveSeed, mulberry32, normal, type Rng } from "./prng.js";

export interface LatencyProxyConfig {
  targetHost: string;
  targetPort: number;
  /** 0/undefined = ephemeral */
  listenPort?: number;
  up: DirectionProfile;
  down: DirectionProfile;
  seed: number;
}

export interface LatencyProxy {
  port: number;
  stats(): ProxyStats;
  stop(): Promise<void>;
}

interface ProxyStats {
  connections: number;
  bytesUp: number;
  bytesDown: number;
  meanAppliedDelayMs: { up: number; down: number };
}

/** How much later than its base delay each chunk is, in order of arrival. */
export function makeJitterSampler(
  model: JitterModel,
  rng: Rng,
  now: () => number = Date.now,
): () => number {
  switch (model.kind) {
    case "none":
      return () => 0;
    case "normal":
      return () => Math.max(0, normal(rng) * model.sigmaMs);
    case "spike": {
      // The link's own events, `perSecond` of them on average, whatever the
      // tick rate: a chance per chunk would double them with twice the chunks
      const gapMs = (): number => (-Math.log(1 - rng()) * 1000) / model.perSecond;
      let nextAt = now() + gapMs();
      return () => {
        const at = now();
        if (at < nextAt) return 0;
        nextAt = at + gapMs();
        return model.minMs + rng() * (model.maxMs - model.minMs);
      };
    }
    // Stall is time-driven, not per-chunk — handled by pauseWindows below
    case "stall":
      return () => 0;
  }
}

/**
 * Forward one direction with delay. Chunks are timestamped on arrival and
 * released no earlier than `arrival + base + jitter`, in arrival order: one
 * queue drained by one timer, so a spike holds everything behind it and
 * nothing passes it.
 */
function pipeDelayed(
  source: Socket,
  dest: Socket,
  profile: DirectionProfile,
  rng: Rng,
  onBytes: (n: number) => void,
  onDelay: (ms: number) => void,
): void {
  const jitter = makeJitterSampler(profile.jitter, rng);
  let lastDeliverAt = 0;
  let sourceEnded = false;
  // One queue and one timer per direction: a timer per chunk let two chunks
  // due at the same millisecond fire in either order (a spiked chunk and the
  // ones clamped behind it), which reordered whole WebSocket frames.
  const queue: { chunk: Buffer; deliverAt: number }[] = [];
  let drain: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    drain = null;
    const now = Date.now();
    while (queue.length > 0 && (queue[0]?.deliverAt ?? Infinity) <= now) {
      const next = queue.shift();
      if (next && !dest.destroyed) dest.write(next.chunk);
    }
    if (queue.length > 0) {
      drain = setTimeout(flush, Math.max(1, (queue[0]?.deliverAt ?? now) - now));
    } else if (sourceEnded && !dest.destroyed) {
      dest.end();
    }
  };

  // Time-driven stall: pause reads from the source in a fixed cycle, so the
  // sender's writes wait in the socket buffers (see module header).
  if (profile.jitter.kind === "stall") {
    const { periodMs, durationMs } = profile.jitter;
    const cycle = () => {
      if (source.destroyed) return;
      source.pause();
      setTimeout(() => {
        if (!source.destroyed) source.resume();
      }, durationMs).unref();
    };
    const timer = setInterval(cycle, periodMs);
    timer.unref();
    source.once("close", () => {
      clearInterval(timer);
    });
  }

  source.on("data", (chunk: Buffer) => {
    onBytes(chunk.length);
    const now = Date.now();
    const delay = profile.baseMs + jitter();
    const deliverAt = Math.max(lastDeliverAt, now + delay);
    lastDeliverAt = deliverAt;
    onDelay(deliverAt - now);
    queue.push({ chunk, deliverAt });
    drain ??= setTimeout(flush, Math.max(1, deliverAt - now));
  });

  // Propagate FIN only after all delayed chunks have flushed
  source.on("end", () => {
    sourceEnded = true;
    if (queue.length === 0 && !dest.destroyed) dest.end();
  });
  source.on("error", () => dest.destroy());
}

export function startLatencyProxy(cfg: LatencyProxyConfig): Promise<LatencyProxy> {
  let connections = 0;
  let bytesUp = 0;
  let bytesDown = 0;
  const delaySums = { up: 0, down: 0 };
  const delayCounts = { up: 0, down: 0 };
  const sockets = new Set<Socket>();

  const server: Server = createServer((client) => {
    const connId = connections++;
    const upstream = createConnection({ host: cfg.targetHost, port: cfg.targetPort });
    sockets.add(client);
    sockets.add(upstream);
    client.setNoDelay(true);
    upstream.setNoDelay(true);
    upstream.on("error", () => client.destroy());
    client.once("close", () => sockets.delete(client));
    upstream.once("close", () => sockets.delete(upstream));

    upstream.on("connect", () => {
      pipeDelayed(
        client,
        upstream,
        cfg.up,
        mulberry32(deriveSeed(cfg.seed, `up:${connId}`)),
        (n) => (bytesUp += n),
        (ms) => {
          delaySums.up += ms;
          delayCounts.up++;
        },
      );
      pipeDelayed(
        upstream,
        client,
        cfg.down,
        mulberry32(deriveSeed(cfg.seed, `down:${connId}`)),
        (n) => (bytesDown += n),
        (ms) => {
          delaySums.down += ms;
          delayCounts.down++;
        },
      );
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(cfg.listenPort ?? 0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("latency proxy: no listen address"));
        return;
      }
      resolve({
        port: address.port,
        stats: () => ({
          connections,
          bytesUp,
          bytesDown,
          meanAppliedDelayMs: {
            up: delayCounts.up > 0 ? delaySums.up / delayCounts.up : 0,
            down: delayCounts.down > 0 ? delaySums.down / delayCounts.down : 0,
          },
        }),
        stop: () =>
          new Promise<void>((res) => {
            for (const s of sockets) s.destroy();
            server.close(() => {
              res();
            });
          }),
      });
    });
  });
}
