// The log is quiet about an agent that waits at a board, and about nothing else.

import { Writable } from "node:stream";
import { expect, it } from "vitest";
import winston from "winston";
import { logger } from "../../utils/logger.js";

it("has no warning for each wait", () => {
  const lines: string[] = [];
  const stream = new Writable({
    write: (chunk, _encoding, done) => {
      lines.push(String(chunk));
      done();
    },
  });
  const transport = new winston.transports.Stream({ stream });
  const { level } = logger;
  logger.level = "warn";
  logger.add(transport);
  // as core tells of a call that took long, and of one that failed
  const call = { category: "quickdraw.call", service: "boardService" };
  logger.warn("a wait", { ...call, method: "wait" });
  logger.warn("a read", { ...call, method: "read" });
  logger.error("a wait that failed", { ...call, method: "wait" });
  logger.remove(transport);
  logger.level = level;
  expect(lines.join("")).toMatch(/^.+a read.+\n.+a wait that failed.+\n$/u);
});
