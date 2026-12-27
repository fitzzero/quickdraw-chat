// An agent at a board, without a model behind it: the tools that the MCP server
// gives to one, called by a test.

import { boardTools } from "../../board-tools.js";

/** One session of an agent. Answers what its tools say. */
export function agentWith(access: Parameters<typeof boardTools>[0]) {
  const tools = new Map(boardTools(access).map(({ name, handler }) => [name, handler]));
  return async (name: string, input: object, signal?: AbortSignal): Promise<string> =>
    (await tools.get(name)?.({ arguments: input, ...(signal && { signal }) })) ?? "no such tool";
}
