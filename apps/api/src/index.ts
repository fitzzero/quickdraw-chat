// oxlint-disable import/max-dependencies -- composition root wires everything
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { config } from "dotenv";
import { checkEnv } from "@fitzzero/quickdraw-core/server";
import { createAuthLimiter, createCallLimiter } from "@fitzzero/quickdraw-core/server/express";
import { disconnectPrisma, prisma, queryLimitProblem } from "@project/db";
import { createAppAuth } from "./auth/index.js";
import {
  apiUrlProblem,
  defaultAccessProblem,
  devAuthFlagProblem,
  encryptionKeyProblem,
  isAllowedOrigin,
  isDevelopmentEnv,
  trustProxyFromEnv,
} from "./auth/config.js";
import { deleteExpiredSessions } from "./auth/sessions.js";
import { db } from "./db.js";
import { qd } from "./quickdraw.js";
import { serviceNames, services } from "./services/index.js";
import { configurePush } from "./services/push-subscription/index.js";
import { registerPushRoutes } from "./services/push-subscription/rest.js";
import { configureUsers } from "./services/user/index.js";
import { startTelemetry } from "./telemetry.js";
import { errorHandler } from "./utils/error-handler.js";
import { configureLogger, logger } from "./utils/logger.js";
// ── quickdraw-game:start ──
import { DEFAULT_TUNABLES, DEFINITION_TYPES, SNAKE_TUNABLES_KEY } from "@project/shared";
import { registerDiscordActivityRoutes } from "./auth/discord-activity.js";
import { onChanged } from "./services/definition/index.js";
import {
  ensureGlobalWorld,
  loadSnakeTunables,
  snakeTunablesOf,
} from "./services/game/bootstrap.js";
import { deleteExpiredParties } from "./services/game/party.js";
import { createGameRuntime } from "./services/game/runtime.js";
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import { boardKeysProblem, createAgentsRouter, takesBoardKeys } from "./auth/board-keys.js";
import { createBoards } from "./services/board/rooms.js";
// ── quickdraw-experimental:end ──

// Load environment variables (scripts/load-env.sh sets them for `bun run dev`;
// these are the fallback for a bare `node dist/index.js`): .env.local, then
// .env, neither over a variable already set. The logger, made as it was
// imported, then reads them again (LOG_LEVEL, NODE_ENV); every other module
// reads the environment when it is called, never when it is imported.
config({ path: process.env.DOTENV_CONFIG_PATH ?? "../../.env.local" });
config();
configureLogger();

// Traces, only when OTEL_EXPORTER_OTLP_ENDPOINT is set (docs/observability.md)
const telemetry = await startTelemetry();
if ("problem" in telemetry) {
  logger.error(`${telemetry.problem} — refusing to start`);
  process.exit(1);
}
const { tracing, stop: stopTelemetry } = telemetry;

// Outside development and test (NODE_ENV unset or "staging" included), the
// API needs production's settings, or it refuses to boot
if (!isDevelopmentEnv()) {
  const settings = checkEnv({
    // ENCRYPTION_KEY: stored OAuth tokens are only encrypted at rest when it
    // is set — a public deploy without it would persist them plaintext.
    // API_URL: the OAuth redirect URIs are {API_URL}/auth/{provider}/callback.
    required: ["DATABASE_URL", "JWT_SECRET", "CLIENT_URL", "API_URL", "ENCRYPTION_KEY"],
    // quickdraw's own check covers NODE_ENV=production alone
    productionOnly: false,
  });
  if (!settings.success) {
    logger.error(`${settings.message} — refusing to start`);
    process.exit(1);
  }
}

// The development sign-ins (development credentials, the mock provider) run
// only under NODE_ENV development or test: a flag set anywhere else refuses
// to boot rather than be ignored
const devAuthError = devAuthFlagProblem();
if (devAuthError !== null) {
  logger.error(`${devAuthError} — refusing to start`);
  process.exit(1);
}

// ── quickdraw-experimental:start ──
// Agents come in with a key only on a developer's machine and at a test site:
// production refuses to boot with BOARD_KEYS=on
const boardKeysError = boardKeysProblem();
if (boardKeysError !== null) {
  logger.error(`${boardKeysError} — refusing to start`);
  process.exit(1);
}
// ── quickdraw-experimental:end ──

// Outside development and test, the grants every signed-in user starts with
// (SERVICE_DEFAULT_ACCESS) stop at Read: refuse to boot with a higher one
const defaultAccessError = defaultAccessProblem();
if (defaultAccessError !== null) {
  logger.error(`${defaultAccessError} — refusing to start`);
  process.exit(1);
}

// A set ENCRYPTION_KEY that is not 64 hex characters would fail every
// sign-in at its first token encryption: refuse to boot instead
const encryptionKeyError = encryptionKeyProblem(process.env.ENCRYPTION_KEY);
if (encryptionKeyError !== null) {
  logger.error(`${encryptionKeyError} — refusing to start`);
  process.exit(1);
}

// Without a limit that it can read, a query would wait for a silent database
// for ever: refuse to boot instead
const queryLimitError = queryLimitProblem();
if (queryLimitError !== null) {
  logger.error(`${queryLimitError} — refusing to start`);
  process.exit(1);
}

// A web app on another machine (CLIENT_URL or EXTRA_ALLOWED_ORIGINS off
// localhost) needs API_URL in every NODE_ENV: the localhost fallback would
// send its sign-ins to http://localhost:<port>. Refuse to boot instead.
const apiUrlError = apiUrlProblem();
if (apiUrlError !== null) {
  logger.error(`${apiUrlError} — refusing to start`);
  process.exit(1);
}

// How many proxies in front to believe for the client's address (the rate
// limits) and protocol: TRUST_PROXY, else 1 in production or behind an https
// API_URL, else none
const trustProxy = trustProxyFromEnv();
if ("problem" in trustProxy) {
  logger.error(`${trustProxy.problem} — refusing to start`);
  process.exit(1);
}
if (trustProxy.source === "API_URL") {
  logger.info(
    "TRUST_PROXY is not set: trusting 1 proxy, since API_URL is https (set TRUST_PROXY to change it)",
  );
}

const PORT = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 4000);
const SERVER_IP = process.env.SERVER_IP ?? "localhost";

const app = express();

// Sign-in: the auth routes kit over the Session table. `onRevoke` ends the
// sockets of a signed-out session; it is called only once the server below exists.
const auth = createAppAuth({
  prisma,
  db,
  serviceNames,
  onRevoke: (userId, sessionId) => {
    // ── quickdraw-experimental:start ──
    // whoever signs out everywhere takes the keys of their agents back, too
    if (sessionId === null) boards.sendAway(userId);
    // ── quickdraw-experimental:end ──
    return server.access.disconnectUser(userId, sessionId === null ? {} : { sessionId });
  },
});

/**
 * CORS for Express and Socket.IO alike: the auth's allowed origins (CLIENT_URL,
 * EXTRA_ALLOWED_ORIGINS, and localhost under NODE_ENV development or test).
 * Requests without an Origin header (curl, same-origin) pass through.
 */
function corsOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  callback(null, origin === undefined || isAllowedOrigin(auth.allowedOrigins, origin));
}

// Middleware
// Behind Cloud Run, a reverse proxy or a tunnel, the X-Forwarded-* headers of
// the proxies trusted above give the client's IP and protocol (none locally)
app.set("trust proxy", trustProxy.value);
app.use(helmet());
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(cookieParser());
app.use(
  express.json({
    // REST here is auth-only (tiny payloads) — raise per-route if a fork
    // adds large webhook/upload bodies; a webhook that checks a signature
    // over the raw body takes express.raw() on its own route
    limit: "100kb",
  }),
);

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// API info: the build it runs (BUILD_VERSION, the deploy's commit in the image)
app.get("/api", (_req, res) => {
  res.json({ message: "API is running", version: process.env.BUILD_VERSION ?? "0.0.1" });
});

// /auth/{google,discord,github,mock}/start and /callback, /auth/providers (the
// sign-ins served now, for the login page), /auth/me, /auth/logout and
// /auth/logout-all (each rate-limited by the kit)
app.use(auth.routes);
// ── quickdraw-game:start ──
// (the kit serves the guest sign-in there too, POST /auth/guest)
// Discord Activity (Embedded App SDK) code exchange, on the kit's sessions
app.use("/auth/discord/activity", createAuthLimiter());
registerDiscordActivityRoutes(app, { keys: auth.keys, db });
// ── quickdraw-game:end ──

// Push sends: web-push from the VAPID keys (none without them); chat pushes
// skip members with a live socket (quickdraw's presence)
configurePush();

// ── quickdraw-game:start ──
// The global world and its chat, made once (tracked writes in a unit of work
// of their own: before the server exists, they reach no one)
await ensureGlobalWorld(db);
// ── quickdraw-game:end ──

// ── quickdraw-experimental:start ──
// The boards that somebody is at, in memory
const boards = createBoards(db);
// ── quickdraw-experimental:end ──

// Every service on Socket.IO (protocol 5) and HTTP (POST /qd/{service}/{method}),
// on this Express app.
const server = qd.createServer({
  app,
  services,
  db,
  logger,
  cors: { origin: corsOrigin, credentials: true },
  auth: auth.server,
  // The socket rate limiter: 600 events a minute (subscriptions and channels
  // not counted), one budget for a signed-in user across all their sockets
  // (every tab) and one for each anonymous socket; an agent's socket is
  // never counted
  rateLimit: { keyBy: "principal", exemptKinds: ["agent"] },
  // the HTTP transport has no limit of its own
  http: { rateLimit: createCallLimiter() },
  // logs the slowest methods when a handler holds the event loop (sampled
  // every 20 ms, read every 10 s: about 0.05% of one CPU when idle)
  stallWatchdog: true,
  // logs each method's count, p50, p95 and size once a minute, for the
  // `quickdraw-stats` command (docs/observability.md). `top` is how many get a
  // line of their own: keep it above the number of methods the app has
  callStats: { top: 200 },
  // a span per call, with its queries inside
  ...(tracing !== undefined && { tracing }),
  // ── quickdraw-game:start ──
  // Peer links between the sockets of an app room, and host mode over them:
  // a party's host serves its world to its players. The server forwards the
  // links' signals and relays their messages, and never reads them
  peers: true,
  // ── quickdraw-game:end ──
});

// A user the admin screens delete loses their open sockets: their sessions
// went with them
configureUsers({
  disconnectUser: (userId) => {
    // ── quickdraw-experimental:start ──
    boards.sendAway(userId);
    // ── quickdraw-experimental:end ──
    return server.access.disconnectUser(userId, { reason: "user deleted" });
  },
});

// Service-worker resubscribe endpoint (REST: SWs have no socket) — rare,
// authenticated traffic, so the auth limiter budget fits
app.use("/api/push", createAuthLimiter());
registerPushRoutes(app, auth.keys);

// ── quickdraw-experimental:start ──
// Agents draw on boards by an entrance of their own, with a key
if (takesBoardKeys()) {
  const { jwtSecret } = auth.keys;
  app.use(createAgentsRouter({ dispatcher: server.dispatcher, prisma, jwtSecret }));
}
// ── quickdraw-experimental:end ──

// After the last route: a refused body or a thrown error is one log line and
// a plain answer, not Express's stack trace
app.use(errorHandler);

// ── quickdraw-game:start ──
// The authoritative snake sim, with the stored tunables; anyone in the
// world's room (spectators too) keeps it running
const game = createGameRuntime(db, { tunables: await loadSnakeTunables(prisma) });
// The loop ticks the sim: snapshots on the world stream, deaths and the
// leaderboard to the world's room
game.loop.start();

// Admin edits to the snake tunables hot-reload the running sim; a deleted or
// disabled row puts the defaults back, as the next start would
onChanged((definition) => {
  if (definition.type === DEFINITION_TYPES.tunables && definition.key === SNAKE_TUNABLES_KEY) {
    game.sim.applyTunables(
      definition.data === null ? DEFAULT_TUNABLES : snakeTunablesOf(definition.data),
    );
    logger.info("Applied updated snake tunables from definition edit");
  }
});
// ── quickdraw-game:end ──

// Expired-session cleanup: expired Session rows are already refused at sign-in;
// this hourly sweep is hygiene so the table doesn't grow unbounded. A plain
// timer.
// ── quickdraw-game:start ──
// Deliberately not the game loop: no database in the tick path
// (game-patterns.md).
// ── quickdraw-game:end ──
const SESSION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
async function cleanupExpiredSessions(): Promise<void> {
  try {
    const count = await deleteExpiredSessions(prisma);
    if (count > 0) logger.info("Deleted expired sessions", { count });
  } catch (error) {
    logger.error("Session cleanup failed", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
void cleanupExpiredSessions();
const sessionCleanupTimer = setInterval(
  () => void cleanupExpiredSessions(),
  SESSION_CLEANUP_INTERVAL_MS,
);
sessionCleanupTimer.unref();

// ── quickdraw-game:start ──
// Ended parties go a day after they ended, with their chats (rows, chat,
// messages and memberships, through the tracked client), on the same hour
async function cleanupEndedParties(): Promise<void> {
  try {
    const count = await deleteExpiredParties(db);
    if (count > 0) logger.info("Deleted ended parties", { count });
  } catch (error) {
    logger.error("Party cleanup failed", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
void cleanupEndedParties();
const partyCleanupTimer = setInterval(
  () => void cleanupEndedParties(),
  SESSION_CLEANUP_INTERVAL_MS,
);
partyCleanupTimer.unref();
// ── quickdraw-game:end ──

/** Graceful shutdown: stop the timers, close the server (calls in flight finish), send the last traces, then the pool. */
async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal}: shutting down`);
  clearInterval(sessionCleanupTimer);
  // ── quickdraw-game:start ──
  clearInterval(partyCleanupTimer);
  game.loop.stop();
  // ── quickdraw-game:end ──
  // ── quickdraw-experimental:start ──
  // Before the server, which waits for calls in flight as it closes: whoever
  // stops this process may not wait that long
  await boards.close();
  // ── quickdraw-experimental:end ──
  await server.close();
  await stopTelemetry();
  await disconnectPrisma();
  process.exit(0);
}
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

// Start server
server.httpServer.listen(PORT, "0.0.0.0", () => {
  logger.info(`🚀 API running at http://${SERVER_IP}:${PORT}`);
  logger.info(`   Health check: http://${SERVER_IP}:${PORT}/health`);
  logger.info(`   Registered services: ${serviceNames().join(", ")}`);
});
