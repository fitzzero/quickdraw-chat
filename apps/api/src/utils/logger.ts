import { createServerLogger } from "@fitzzero/quickdraw-core/server/app";

/**
 * The API's log: JSON lines under NODE_ENV=production, readable ones elsewhere,
 * and all of it on stderr in the MCP server. An error goes in as it is, among the
 * fields: `logger.error("The mail didn't go out", { userId, error })`.
 */
export const logger = createServerLogger();

/** The same log, with the service's name in each line. */
export function createServiceLogger(service: string): typeof logger {
  return logger.child({ service });
}
