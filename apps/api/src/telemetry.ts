/**
 * Traces, for whoever wants them: each call as a span with its database
 * queries inside, sent over OTLP to any OpenTelemetry backend. Off until
 * OTEL_EXPORTER_OTLP_ENDPOINT is set. How to read them: docs/observability.md.
 *
 * What it needs is loaded only then. It takes a tenth of a second, and where
 * the API sleeps until somebody comes, that person waits for its start. So at
 * the top of this file those packages give nothing but their types.
 */
import type { ServerTracing } from "@fitzzero/quickdraw-core/server";
import type { SpanExporter } from "@opentelemetry/sdk-trace-node";
import { isDevelopmentEnv } from "./auth/config.js";
import { errorMeta, logger } from "./utils/logger.js";

/** How long a stop waits for the last spans to leave: a backend that is down must not hold it. */
const STOP_TIMEOUT_MS = 3_000;

interface Telemetry {
  /** For `createServer({ tracing })`: a span per call. Undefined when traces are off. */
  readonly tracing: ServerTracing | undefined;
  /** Sends the spans still in memory, for 3 seconds at most. Never rejects. */
  readonly stop: () => Promise<void>;
}

/** The share of traces to keep: OTEL_TRACES_SAMPLER_ARG, else all in development and a tenth elsewhere. */
function sampleRatio(): number | { readonly problem: string } {
  const set = process.env.OTEL_TRACES_SAMPLER_ARG?.trim() ?? "";
  if (set === "") return isDevelopmentEnv() ? 1 : 0.1;
  const ratio = Number(set);
  if (ratio >= 0 && ratio <= 1) return ratio;
  return { problem: `OTEL_TRACES_SAMPLER_ARG must be a number from 0 to 1, not "${set}"` };
}

/** Logs the first failed export of an outage: OpenTelemetry itself drops the spans and says nothing. */
function warnOnce(exporter: SpanExporter): SpanExporter {
  let failing = false;
  return {
    export: (spans, done) => {
      exporter.export(spans, (result) => {
        if (result.error !== undefined && !failing) {
          const { message, code } = errorMeta(result.error);
          logger.warn("Traces are not reaching OTEL_EXPORTER_OTLP_ENDPOINT, and are dropped", {
            // a refused connection to a name with two addresses has a code alone
            error: message === "" ? code : message,
          });
        }
        failing = result.error !== undefined;
        done(result);
      });
    },
    shutdown: () => exporter.shutdown(),
  };
}

/**
 * Starts tracing when OTEL_EXPORTER_OTLP_ENDPOINT is set, and does nothing
 * otherwise. `problem` instead when a setting is wrong: the server refuses to
 * boot. Whether the endpoint answers is no part of that. Reads the environment
 * when called, since index.ts loads its .env files after its imports.
 */
export async function startTelemetry(): Promise<Telemetry | { readonly problem: string }> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ?? "";
  if (endpoint === "") return { tracing: undefined, stop: () => Promise.resolve() };
  // The exporter reads the variable itself, and would send a URL it cannot
  // parse to localhost
  if (!/^https?:\/\//i.test(endpoint) || !URL.canParse(endpoint)) {
    return { problem: "OTEL_EXPORTER_OTLP_ENDPOINT must be an http:// or https:// URL" };
  }
  const ratio = sampleRatio();
  if (typeof ratio !== "number") return ratio;

  const [
    { BatchSpanProcessor, NodeTracerProvider, ParentBasedSampler, TraceIdRatioBasedSampler },
    { OTLPTraceExporter },
    { resourceFromAttributes },
    { PrismaInstrumentation },
    { otelTracing },
  ] = await Promise.all([
    import("@opentelemetry/sdk-trace-node"),
    import("@opentelemetry/exporter-trace-otlp-proto"),
    import("@opentelemetry/resources"),
    import("@prisma/instrumentation"),
    import("@fitzzero/quickdraw-core/server/otel"),
  ]);
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      "service.name": process.env.OTEL_SERVICE_NAME ?? "quickdraw-starter-api",
    }),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(ratio) }),
    spanProcessors: [new BatchSpanProcessor(warnOnce(new OTLPTraceExporter()))],
  });
  // Registers the context manager too, which puts a query inside its call
  provider.register();
  const prismaSpans = new PrismaInstrumentation();
  prismaSpans.setTracerProvider(provider);
  prismaSpans.enable();
  logger.info(`Tracing is on: ${String(ratio * 100)}% of traces are sent`);

  return {
    tracing: otelTracing({ tracer: provider.getTracer("quickdraw") }),
    stop: async () => {
      const timeout = new Promise<void>((resolve) => {
        setTimeout(resolve, STOP_TIMEOUT_MS).unref();
      });
      // a failed last export has been logged already
      await Promise.race([provider.shutdown().catch(() => undefined), timeout]);
    },
  };
}
