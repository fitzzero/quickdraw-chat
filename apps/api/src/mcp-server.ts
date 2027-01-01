#!/usr/bin/env node
/**
 * The MCP server for Claude Code and Cursor (the root `.mcp.json`):
 * `node dist/mcp-server.js`. It serves the service methods as tools over stdio,
 * each call through a dispatcher of its own, so input validation, access checks
 * and limits apply as on a socket. What an agent gets of the app is `mcp` in
 * app.ts.
 *
 * Who the session acts for: MCP_USER_ID, with the user's grants; without it the
 * session is anonymous and may call "public" methods only. This process has no
 * sockets, so the API server's subscribers learn about its writes on their next
 * read, not live.
 */
import { startMcp } from "@fitzzero/quickdraw-core/server/app";

await startMcp(() => import("./app.js"));
