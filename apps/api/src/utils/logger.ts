import winston from "winston";

const { combine, timestamp, printf, colorize } = winston.format;

const customFormat = printf(({ level, message, timestamp: ts, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
  return `${ts} [${level}]: ${message}${metaStr}`;
});

// GCP Cloud Logging severity mapping for production JSON format
const gcpSeverity = winston.format((info) => {
  const severityMap: Record<string, string> = {
    error: "ERROR",
    warn: "WARNING",
    info: "INFO",
    debug: "DEBUG",
  };
  info.severity = severityMap[info.level] ?? "DEFAULT";
  return info;
});

// ── quickdraw-experimental:start ──
/**
 * quickdraw-5.0 finding: core warns of each call that takes longer than a second,
 * whichever method it is. An agent waits at a board for up to 50 seconds on
 * purpose, and then again. Nobody has to read of that.
 */
const withoutWaits = winston.format((info) => {
  const { level, category, service, method } = info;
  const isWait = service === "boardService" && method === "wait";
  return level === "warn" && category === "quickdraw.call" && isWait ? false : info;
});
// ── quickdraw-experimental:end ──

/** The logger's options, from the environment as it is now. */
function loggerOptions(): winston.LoggerOptions {
  // MCP mode: every log to stderr, so stdout carries only the JSON-RPC
  const transport =
    process.env.MCP_MODE === "true"
      ? new winston.transports.Stream({ stream: process.stderr })
      : new winston.transports.Console();
  return {
    level: process.env.LOG_LEVEL ?? "info",
    format: combine(
      // ── quickdraw-experimental:start ──
      withoutWaits(),
      // ── quickdraw-experimental:end ──
      timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
      process.env.NODE_ENV === "production"
        ? combine(gcpSeverity(), winston.format.json())
        : combine(colorize(), customFormat),
    ),
    transports: [transport],
  };
}

export const logger = winston.createLogger(loggerOptions());

/**
 * Reads the environment again, for a root that loads it after this module
 * made the logger (index.ts's .env files: its imports run before its body).
 * The child loggers write through this one, so they follow.
 */
export function configureLogger(): void {
  logger.configure(loggerOptions());
}

/** Create a service-scoped child logger with a `service` field. */
export function createServiceLogger(serviceName: string): winston.Logger {
  return logger.child({ service: serviceName });
}

/** Extract structured error metadata from an unknown error value. */
export function errorMeta(error: unknown): { message: string; stack?: string; code?: string } {
  if (error instanceof Error) {
    return {
      message: error.message,
      stack: error.stack,
      ...("code" in error && typeof error.code === "string" ? { code: error.code } : {}),
    };
  }
  return { message: String(error) };
}
