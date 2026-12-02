/** Browser-context globals referenced inside page.evaluate callbacks. */
interface Window {
  /** The game page's bench sink (apps/web/src/game/bench.ts): the telemetry batches it parsed. */
  QuickdrawBench?: {
    batches: unknown[];
    push: (json: string) => void;
    drain: () => import("./run.js").TelemetryBatch[];
  };
  /** What bench:play's page hooks record (probe-live.ts `PAGE_HOOKS`). */
  __quickdrawPlay?: Partial<import("./play-report.js").PageSamples>;
}
