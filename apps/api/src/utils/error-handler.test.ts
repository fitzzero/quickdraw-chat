import { createServer, type Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "./error-handler.js";
import { logger } from "./logger.js";

const info = vi.spyOn(logger, "info").mockReturnValue(logger);
const error = vi.spyOn(logger, "error").mockReturnValue(logger);
// where Express's own handler prints its stack traces
const consoleError = vi.spyOn(console, "error").mockReturnValue(undefined);

let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  // Express's own handler is silent under "test"
  app.set("env", "development");
  app.use(express.json({ limit: "100kb" }));
  app.post("/echo", (req, res) => {
    res.json(req.body);
  });
  app.get("/throws", () => {
    throw new Error("the database is at 10.0.0.1");
  });
  app.get("/started", (_req, res, next) => {
    res.write("half an ans");
    next(new Error("lost the rest"));
  });
  app.use(errorHandler);
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  url = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
  });
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
});

/** Posts `body` as JSON to a route that takes it. */
async function post(body: string): Promise<Response> {
  return fetch(`${url}/echo?code=secret`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

describe("errorHandler", () => {
  it("answers broken JSON with 400 and logs one info line, without the error's text", async () => {
    const res = await post('{"password": hunter2');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Bad Request" });
    expect(info.mock.calls).toEqual([
      ["Request refused", { status: 400, method: "POST", path: "/echo" }],
    ]);
    expect(error).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("answers a body over the limit with 413", async () => {
    const res = await post(JSON.stringify("x".repeat(101 * 1024)));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "Payload Too Large" });
    expect(info).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });

  it("answers a thrown error with 500 and logs one error line with its stack", async () => {
    const stack: unknown = expect.stringContaining("error-handler.test.ts");
    const res = await fetch(`${url}/throws`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal Server Error" });
    expect(error.mock.calls).toEqual([
      [
        "Request failed",
        {
          status: 500,
          method: "GET",
          path: "/throws",
          error: {
            message: "the database is at 10.0.0.1",
            stack,
          },
        },
      ],
    ]);
    expect(info).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("closes the connection when the response has already started", async () => {
    await expect(fetch(`${url}/started`).then(async (res) => res.text())).rejects.toThrow();
    expect(error).toHaveBeenCalledTimes(1);
  });
});
