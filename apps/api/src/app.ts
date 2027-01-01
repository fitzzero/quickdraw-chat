// oxlint-disable import/max-dependencies -- all of the server is put together here
/**
 * What this server is. `index.ts` starts it, `mcp-server.ts` serves it to an
 * agent, and the tests build it over their own database. quickdraw brings the
 * rest: the settings and the refusals to start with a wrong one, the headers,
 * CORS and the body's limit, sign-in over User, Account and Session, the limits
 * for calls, traces, and the end when the process is told to stop.
 */

import {
  // ── quickdraw-experimental:start ──
  apiUrl,
  // ── quickdraw-experimental:end ──
  defineApp,
} from "@fitzzero/quickdraw-core/server/app";
import { createAuthLimiter } from "@fitzzero/quickdraw-core/server/express";
import * as database from "@project/db";
import { agentPrincipal, qd, userPrincipal } from "./quickdraw.js";
import { services } from "./services/index.js";
import { configurePush } from "./services/push-subscription/index.js";
import { registerPushRoutes } from "./services/push-subscription/rest.js";
import { configureUsers } from "./services/user/index.js";
import { logger } from "./utils/logger.js";
import { previewOrigins } from "./utils/preview-origins.js";
// ── quickdraw-game:start ──
import { registerDiscordActivityRoutes } from "./auth/discord-activity.js";
import { guestProvider } from "./auth/guest.js";
import { startGame } from "./services/game/start.js";
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import { boardAccessFrom, boardTools } from "./board-tools.js";
import {
  boardKeyFor,
  boardKeysProblem,
  createAgentsRouter,
  takesBoardKeys,
} from "./services/board/keys.js";
// ── quickdraw-experimental:end ──

/** A file at the root of the repository, from `src` and from `dist` alike. */
const atRoot = (name: string): URL => new URL(`../../../${name}`, import.meta.url);

export const app = defineApp(qd, {
  name: "quickdraw-starter",
  version: "0.0.1",
  database,
  services,
  logger,
  // For a bare `node dist/index.js` and an agent's MCP server.
  // scripts/load-env.sh has set them already for `bun run dev`
  envFiles: [atRoot(".env.local"), atRoot(".env")],
  allowedOrigins: previewOrigins,
  // ── quickdraw-experimental:start ──
  // Agents come in with a key only on a developer's machine and at a test site
  problems: [boardKeysProblem],
  // ── quickdraw-experimental:end ──

  signIn: (
    // ── quickdraw-game:start ──
    { prisma }: typeof database,
    // ── quickdraw-game:end ──
  ) => ({
    // In the order in which the login page lists them. One without its keys isn't there
    with: [
      "google",
      "discord",
      "github",
      "demo",
      // ── quickdraw-game:start ──
      guestProvider(prisma),
      // ── quickdraw-game:end ──
    ],
    loadPrincipal: userPrincipal,
    // A sign-in leads straight back to its page, or to the home page when it had none
    successPath: "/",
  }),

  // ── quickdraw-game:start ──
  // Peer links between the sockets of an app room, and host mode over them:
  // a party's host serves its world to its players. The server forwards the
  // links' signals and relays their messages, and never reads them
  server: { peers: true },
  // ── quickdraw-game:end ──

  routes: (express, running) => {
    const { server, keys } = running;
    // Push sends: web-push from the VAPID keys (none without them); chat pushes
    // skip members with a live socket (quickdraw's presence)
    configurePush();
    // Service-worker resubscribe endpoint (REST: SWs have no socket): rare,
    // authenticated traffic, so the auth limiter budget fits
    express.use("/api/push", createAuthLimiter());
    registerPushRoutes(express, keys);

    // A user the admin screens delete loses their open sockets: their sessions
    // went with them
    configureUsers({
      disconnectUser: (userId) => server.access.disconnectUser(userId, { reason: "user deleted" }),
    });

    // ── quickdraw-game:start ──
    // Discord Activity (Embedded App SDK) code exchange, on the sign-in's sessions
    express.use("/auth/discord/activity", createAuthLimiter());
    registerDiscordActivityRoutes(express, { keys, db: running.database.db });
    // ── quickdraw-game:end ──

    // ── quickdraw-experimental:start ──
    // Agents draw on boards by an entrance of their own, with a key
    if (takesBoardKeys()) {
      const { dispatcher } = server;
      const { prisma } = running.database;
      express.use(createAgentsRouter({ dispatcher, prisma, jwtSecret: keys.jwtSecret }));
    }
    // ── quickdraw-experimental:end ──

    // ── quickdraw-game:start ──
    // The server listens once the world is there
    return startGame(server.httpServer, running.database);
    // ── quickdraw-game:end ──
  },

  mcp: {
    loadPrincipal: agentPrincipal,
    without: [
      // only a person may call it (kinds: ["user"]), so none of its tools would ever answer
      "pushService",
      // ── quickdraw-game:start ──
      // every game method binds to a live sim and its players' sockets, and
      // there is no sim loop in the MCP server's process
      "gameService",
      // ── quickdraw-game:end ──
      // ── quickdraw-experimental:start ──
      // a board that somebody draws on lives in the API's memory, and the MCP
      // server would write past it. Its own tools below call the API instead
      "boardService",
      // ── quickdraw-experimental:end ──
    ],
    // only a person may delete a chat, by either method, or create, edit (grants
    // included) or delete a user through the admin kit (kinds: ["user"])
    exclude: [
      "chatService.deleteChat",
      "chatService.adminDelete",
      "userService.adminCreate",
      "userService.adminUpdate",
      "userService.adminDelete",
      "userService.adminSetGrants",
    ],
    // ── quickdraw-experimental:start ──
    tools: (running) =>
      boardTools({
        ...boardAccessFrom(process.env, {
          api: apiUrl,
          // The secret is read once a key is made, or an agent without boards would need one
          key: () =>
            boardKeyFor(
              process.env.MCP_USER_ID ?? "",
              running.database.prisma,
              running.keys.jwtSecret,
            ),
        }),
        // Whoever still waits at a board when the agent's session ends waits for nobody
        session: running.ends,
      }),
    // ── quickdraw-experimental:end ──
  },
});
