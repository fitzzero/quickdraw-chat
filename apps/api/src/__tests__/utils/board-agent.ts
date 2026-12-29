// An agent at a board, without a model behind it: the tools that the MCP server
// gives to one, called by a test.

import { boardTools } from "../../board-tools.js";
import { ABOUT_BOARDS } from "../../services/board/whose.js";

/** The last line for an agent that has done something while a person is there. */
export const WAIT_AGAIN = "Once you're done, wait again, or you won't hear what they say next.";
/** An answer without that line, and without the one above each answer, so a test can compare all the rest. */
export const beforeWaiting = (says: string): string =>
  says.replace(`${ABOUT_BOARDS}\n`, "").replace(`\n${WAIT_AGAIN}`, "");

/** One session of an agent. Answers what its tools say. */
export function agentWith(access: Parameters<typeof boardTools>[0]) {
  const tools = new Map(boardTools(access).map(({ name, handler }) => [name, handler]));
  return async (name: string, input: object, signal?: AbortSignal): Promise<string> =>
    beforeWaiting(
      (await tools.get(name)?.({ arguments: input, ...(signal && { signal }) })) ?? "no such tool",
    );
}
