// startTelemetry: off without the endpoint, refuses a wrong setting, sends a
// call's span to the endpoint, and warns once when nothing takes the traces.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTelemetry } from "./telemetry.js";
import { logger } from "./utils/logger.js";

let backend: Server | undefined;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  backend?.close();
  backend = undefined;
});

/** A backend that answers every export with `status`, and the paths it was asked for. */
async function startBackend(status: number): Promise<string[]> {
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url ?? "");
    req.resume();
    res.writeHead(status).end();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  backend = server;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a server listening on TCP has an AddressInfo
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", `http://127.0.0.1:${String(port)}`);
  return paths;
}

/** Starts tracing, runs one call inside a span and stops, which sends it. */
async function traceOnce(): Promise<void> {
  const telemetry = await startTelemetry();
  if ("problem" in telemetry) throw new Error(telemetry.problem);
  const call = {
    service: "chatService",
    name: "get",
    requestId: "1",
    transport: "socket",
  } as const;
  await telemetry.tracing?.run({ kind: "call", ...call }, () => Promise.resolve());
  await telemetry.stop();
}

describe("startTelemetry", () => {
  it("traces nothing without the endpoint, whatever the ratio", async () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "");
    vi.stubEnv("OTEL_TRACES_SAMPLER_ARG", "abc");
    expect(await startTelemetry()).toMatchObject({ tracing: undefined });
  });

  it.each(["abc", "1.5", "-1"])("refuses the ratio %s", async (ratio) => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://localhost:4318");
    vi.stubEnv("OTEL_TRACES_SAMPLER_ARG", ratio);
    expect(await startTelemetry()).toEqual({
      problem: `OTEL_TRACES_SAMPLER_ARG must be a number from 0 to 1, not "${ratio}"`,
    });
  });

  it("refuses an endpoint without http://, which the exporter would replace with localhost", async () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "traces.example.com:4318");
    expect(await startTelemetry()).toHaveProperty("problem");
  });

  it("sends a span to the endpoint when it stops", async () => {
    const paths = await startBackend(200);
    await traceOnce();
    expect(paths).toEqual(["/v1/traces"]);
  });

  it("sends nothing at a ratio of 0", async () => {
    const paths = await startBackend(200);
    vi.stubEnv("OTEL_TRACES_SAMPLER_ARG", "0");
    await traceOnce();
    expect(paths).toEqual([]);
  });

  it("warns, and stops all the same, when the backend refuses the traces", async () => {
    await startBackend(400);
    const warn = vi.spyOn(logger, "warn").mockReturnValue(logger);
    await traceOnce();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
