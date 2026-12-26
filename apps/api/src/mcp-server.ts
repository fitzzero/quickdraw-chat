/**
 * MCP Server for Claude Code / Cursor
 *
 * Serves the API's service methods to an agent as MCP tools over stdio
 * (JSON-RPC 2.0): one tool per method, generated from the contracts at start
 * (`{service}_{method}`, described by the method's `describe`, its input's
 * JSON Schema as the tool's arguments). Every call goes through this
 * process's own dispatcher with transport "mcp", so input validation, access
 * checks and limits apply exactly as on a socket. Writes go through the
 * tracked client; this process has no sockets, so the API server's
 * subscribers learn about them on their next read, not live.
 *
 * Who the session acts for: MCP_USER_ID, with the user's grants;
 * without it the session is anonymous and may call "public" methods only.
 */

import * as path from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";
import { createMcpRegistry, createMcpStdioServer } from "@fitzzero/quickdraw-core/server/mcp";
import type { AppPrincipal } from "./quickdraw.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../../..");

const envFile =
  process.env.DOTENV_CONFIG_PATH !== undefined && process.env.DOTENV_CONFIG_PATH !== ""
    ? path.resolve(process.env.DOTENV_CONFIG_PATH)
    : path.join(projectRoot, ".env.local");
config({ path: envFile });
config({ path: path.join(projectRoot, ".env") });

// As index.ts does: outside development and test, refuse to start with a
// default grant (SERVICE_DEFAULT_ACCESS) above Read. On stderr, since stdout
// carries the protocol. Imported here, after the .env files: the logger it
// loads reads them
const { defaultAccessProblem } = await import("./auth/config.js");
const defaultAccessError = defaultAccessProblem();
if (defaultAccessError !== null) {
  process.stderr.write(`${defaultAccessError} — refusing to start\n`);
  process.exit(1);
}

const { db, prisma } = await import("@project/db");
const { agentPrincipal, qd } = await import("./quickdraw.js");
const { serviceNames, services } = await import("./services/index.js");
const { createGrantsLoader } = await import("./auth/grants.js");
// ── quickdraw-experimental:start ──
const { boardKeyFor } = await import("./auth/board-keys.js");
const { allowedOriginsFromEnv, apiUrl, jwtSecretFromEnv } = await import("./auth/config.js");
const { boardTools, plainText } = await import("./board-tools.js");

// A session ends when its client closes stdin. Whatever still waits at a board
// then waits for nobody. This has to hear of it before the server below, which
// lets every call finish
const session = new AbortController();
process.stdin.once("end", () => {
  session.abort();
});
// ── quickdraw-experimental:end ──

/** The services whose methods are not tools. */
const notServed = new Set<string>([
  // pushService: only a person may call it (kinds: ["user"]), and this
  // server's caller is an agent, so none of its tools would ever answer
  "pushService",
  // ── quickdraw-game:start ──
  // gameService: every game method binds to a live sim and its players'
  // sockets, and there is no sim loop in this process. See
  // .claude/rules/api-conventions.md.
  "gameService",
  // ── quickdraw-game:end ──
  // ── quickdraw-experimental:start ──
  // boardService: a board that somebody draws on lives in the API's memory, and
  // this process would write past it. board-tools.ts calls the API instead
  "boardService",
  // ── quickdraw-experimental:end ──
]);
const mcpServices = services.filter((service) => !notServed.has(service.name));

// Where grants are stored, as the API's createServer names it (auth/index.ts),
// so this dispatcher agrees with the API's: the admin kit treats the column
// it names as the grants field (`serviceAccess` is one by its name already;
// a renamed column would need this)
const dispatcher = qd.createDispatcher({
  services,
  db,
  serviceAccessSource: { model: "user", column: "serviceAccess" },
});
const loadServiceAccess = createGrantsLoader({ prisma, serviceNames });

const registry = createMcpRegistry({
  services: mcpServices,
  dispatcher,
  // only a person may delete a chat, by either method, or create, edit
  // (grants included) or delete a user through the admin kit
  // (kinds: ["user"]): no tool for them
  exclude: [
    "chatService.deleteChat",
    "chatService.adminDelete",
    "userService.adminCreate",
    "userService.adminUpdate",
    "userService.adminDelete",
  ],
  // an agent acting for the user: a method or service with kinds: ["user"]
  // refuses it, whatever the user's grants
  principal: async (): Promise<AppPrincipal | null> => {
    const userId = process.env.MCP_USER_ID;
    if (userId === undefined || userId === "") {
      return null;
    }
    return { ...agentPrincipal(userId), serviceAccess: await loadServiceAccess(userId) };
  },
  customTools: [
    // ── quickdraw-experimental:start ──
    ...boardTools({
      api: apiUrl,
      // CLIENT_URL
      web: () => String(allowedOriginsFromEnv()[0]),
      key: () => boardKeyFor(process.env.MCP_USER_ID ?? "", prisma, jwtSecretFromEnv()),
      session: session.signal,
    }),
    // ── quickdraw-experimental:end ──
  ],
});

// ── quickdraw-experimental:start ──
const output = plainText();
output.pipe(process.stdout);
// ── quickdraw-experimental:end ──

createMcpStdioServer({
  // ── quickdraw-experimental:start ──
  output,
  // ── quickdraw-experimental:end ──
  name: "quickdraw-chat-mcp",
  version: "0.1.0",
  registry,
});
