// oxlint-disable import/max-dependencies -- the sign-in's composition root: every provider, the sessions, the grants and the principal
// The app's sign-in, on the auth routes kit: Google, Discord, GitHub and the
// development mock as one Express middleware over the Session table (which
// also answers GET /auth/providers, the sign-ins it serves, for the login
// page), the `authenticate` that checks those sessions on every handshake and
// HTTP call (plus development credentials), and the grants loader. One
// function builds it for a database, so the server and the tests sign in the
// same way.
// ── quickdraw-game:start ──
// The game adds guests to the middleware, and the netcode bench signs in
// through it too.
// ── quickdraw-game:end ──

import type { Tracked } from "@fitzzero/quickdraw-core/prisma";
import type { ServerAuth } from "@fitzzero/quickdraw-core/server";
import {
  createAuthRoutes,
  discord,
  github,
  google,
  mock,
  socketAuth,
  type AllowedOrigin,
  type AuthProvider,
  type AuthRoutes,
  type SessionKeys,
} from "@fitzzero/quickdraw-core/server/auth";
import type { PrismaClient } from "@project/db";
import { qd, userPrincipal, type AppPrincipal } from "../quickdraw.js";
import { logger } from "../utils/logger.js";
import { allowedOriginsFromEnv, apiUrl, developmentPod, jwtSecretFromEnv } from "./config.js";
import { devCredentials } from "./dev-credentials.js";
import { createGrantsLoader } from "./grants.js";
import { prismaSessions } from "./sessions.js";
import { listMockUsers, upsertOAuthUser } from "./users.js";
// ── quickdraw-game:start ──
import { guestProvider } from "./guest.js";
// ── quickdraw-game:end ──

export interface AppAuthOptions {
  /**
   * The untracked client: the sessions, the grants loader and the mock's
   * user list.
   * ── quickdraw-game:start ──
   * The guest sign-in creates its users through it too.
   * ── quickdraw-game:end ──
   */
  readonly prisma: PrismaClient;
  /** The tracked client sign-ins write users through, so the screens showing a user hear it. */
  readonly db: Tracked<PrismaClient>;
  /** Every service name, for ADMIN_EMAILS' Admin on all of them. */
  readonly serviceNames: () => readonly string[];
  /**
   * Ends the open sockets of a revoked session (`sessionId`) or of every
   * session of the user (`null`): `server.access.disconnectUser`.
   */
  readonly onRevoke?: (userId: string, sessionId: string | null) => unknown;
  /** The web app's origins. Default: from the environment (`allowedOriginsFromEnv`). */
  readonly allowedOrigins?: readonly AllowedOrigin[];
  /** Signs the session JWTs. Default: JWT_SECRET (a fixed development secret under NODE_ENV development or test). */
  readonly jwtSecret?: string;
}

export interface AppAuth {
  /** Where sessions are stored, and the secret their JWTs are signed with. */
  readonly keys: SessionKeys;
  /** The web app's origins: CORS, sign-in returns, cookie-authenticated sockets. */
  readonly allowedOrigins: readonly AllowedOrigin[];
  /**
   * The sign-in routes under /auth, as one Express middleware. They answer
   * `GET /auth/providers` with the sign-ins they serve now
   * (`{ providers: [{ id, name, kind }] }`, `routes.providers()` in
   * process), so the login page offers nothing that answers 404.
   */
  readonly routes: AuthRoutes;
  /** `createServer`'s `auth`. */
  readonly server: Required<
    Pick<ServerAuth<AppPrincipal>, "authenticate" | "loadServiceAccess" | "serviceAccessSource">
  >;
}

/**
 * The sign-ins, in the order the login page lists them: Google, Discord and
 * GitHub when their credentials are set (`optional` builds nothing without
 * them, which the kit skips, and refuses one set without the other), then
 * the development mock.
 * ── quickdraw-game:start ──
 * The game's guests come last.
 * ── quickdraw-game:end ──
 */
function providersFor(prisma: PrismaClient): (AuthProvider | undefined)[] {
  const env = process.env;
  const port = env.BACKEND_PORT ?? env.PORT ?? "4000";
  return [
    google.optional({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      // ask Google for a refresh token
      params: { access_type: "offline", prompt: "consent" },
    }),
    discord.optional({ clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET }),
    // its email is an address GitHub's /user/emails lists as verified; with
    // none verified the user gets a placeholder address (users.ts)
    github.optional({ clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET }),
    // Served only while isMockOAuthEnabled(): ENABLE_MOCK_OAUTH=true under
    // NODE_ENV development or test. Its token and userinfo requests loop back
    // to this process, since API_URL may not be reachable from inside a
    // container.
    mock({ listUsers: () => listMockUsers(prisma), internalUrl: `http://localhost:${port}` }),
    // ── quickdraw-game:start ──
    guestProvider(prisma),
    // ── quickdraw-game:end ──
  ];
}

/**
 * In a Conveyor pod, in development: the routes with their redirects to the
 * API itself sent as a path, so the browser stays at the address it came by,
 * localhost or a preview. The mock's picker and its callback are such. A path
 * that a browser would read as another site ("//evil.example.com") isn't sent
 * as one: that redirect stays whole.
 *
 * quickdraw-5.0 finding: the kit has one `publicUrl` for every request, and a
 * pod's API answers at two addresses, one of which it can't know.
 */
function stayingAtTheirHost(routes: AuthRoutes, publicUrl: string): AuthRoutes {
  if (developmentPod() === undefined) return routes;
  const own = `${new URL(publicUrl).origin}/`;
  const atTheirHost = (location: string): string => {
    if (!location.startsWith(own)) return location;
    const path = location.slice(own.length - 1);
    // a browser reads a backslash as "/"
    return /^\/[/\\]/u.test(path) ? location : path;
  };
  const handler = (...[req, res, next]: Parameters<AuthRoutes>): void => {
    const setHeader = res.setHeader.bind(res);
    res.setHeader = (name: string, value: string | string[]) =>
      setHeader(
        name,
        name.toLowerCase() === "location" && typeof value === "string" ? atTheirHost(value) : value,
      );
    routes(req, res, next);
  };
  return Object.assign(handler, { providers: () => routes.providers() });
}

/** The app's sign-in for one database. */
export function createAppAuth(options: AppAuthOptions): AppAuth {
  const { prisma } = options;
  const keys: SessionKeys = {
    sessions: prismaSessions(prisma),
    jwtSecret: options.jwtSecret ?? jwtSecretFromEnv(),
  };
  const allowedOrigins = options.allowedOrigins ?? allowedOriginsFromEnv();
  const publicUrl = apiUrl();
  const kitRoutes = createAuthRoutes({
    // GET /auth/providers lists those served now: the mock only while it is
    // mounted (enabled as the routes are made) and still enabled
    providers: providersFor(prisma),
    ...keys,
    onLogin: (profile, provider) => qd.run(() => upsertOAuthUser(options.db, profile, provider)),
    allowedOrigins,
    publicUrl,
    successPath: "/auth/callback",
    errorPath: "/auth/login",
    onRevoke: options.onRevoke,
    logger,
  });
  return {
    keys,
    allowedOrigins,
    routes: stayingAtTheirHost(kitRoutes, publicUrl),
    server: {
      // sessions (a token or the cookie), and with ENABLE_DEV_CREDENTIALS a
      // socket naming a user (`auth: { userId }`): an editor's client,
      // load-test bots. Both sign in as `kind: "user"`
      authenticate: socketAuth({
        ...keys,
        allowedOrigins,
        devCredentials: devCredentials(prisma),
        loadPrincipal: userPrincipal,
      }),
      loadServiceAccess: createGrantsLoader({ prisma, serviceNames: options.serviceNames }),
      // a tracked write to User.serviceAccess (the admin kit's grants editor)
      // refreshes the user's open sockets
      serviceAccessSource: { model: "user", column: "serviceAccess" },
    },
  };
}
