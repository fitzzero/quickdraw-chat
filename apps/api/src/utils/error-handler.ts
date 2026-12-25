import { STATUS_CODES } from "node:http";
import type { NextFunction, Request, Response } from "express";
import { errorMeta, logger } from "./logger.js";

/** The 4xx or 5xx status an error carries (body-parser's do), else 500. */
function statusOf(error: unknown): number {
  if (typeof error !== "object" || error === null) return 500;
  const status =
    ("status" in error ? error.status : undefined) ??
    ("statusCode" in error ? error.statusCode : undefined);
  return typeof status === "number" && status in STATUS_CODES && status >= 400 ? status : 500;
}

/**
 * The app's error handler, registered after its last route, in place of
 * Express's own, which prints a stack trace for every refused body. It logs
 * one line and answers with the status's own words, never the error's.
 *
 * A 4xx is the caller's fault: `info`, without the error's text, which can
 * quote the body. A 5xx is ours: `error`, with message and stack. The path is
 * logged without its query, which can hold a sign-in's code.
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  // Express takes only a function of four parameters for an error handler
  _next: NextFunction,
): void {
  const status = statusOf(error);
  const request = { status, method: req.method, path: req.path };
  if (status >= 500) {
    logger.error("Request failed", { ...request, error: errorMeta(error) });
  } else {
    logger.info("Request refused", request);
  }

  // Too late for another status: a closed connection tells the caller that
  // the answer is not whole
  if (res.headersSent) {
    req.socket.destroy();
    return;
  }
  res.status(status).json({ error: STATUS_CODES[status] });
}
