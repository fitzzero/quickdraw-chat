/**
 * Keys with which an agent draws on boards. A key acts for the person it was
 * made for, and opens boards and nothing else:
 *
 * - **It has an entrance of its own,** `POST /agents/{service}/{method}`. The
 *   sign-in, the sockets, `/qd` and the REST routes don't know keys, and this
 *   entrance knows nothing but keys.
 * - **It's of a kind of its own.** `"board-agent"` is no default kind, so a
 *   service refuses it unless it names it, and only `boardService` does.
 * - **It has no service-wide grant,** whatever its person has. So an
 *   administrator's agent sees the administrator's own boards, and not
 *   everybody's.
 *
 * It's a session of its own sort: a row in `sessions` with the provider
 * `board-key`. Taking a key back is deleting its row, and "Sign Out All Devices"
 * takes all of them back. It's signed with a secret of its own, so a key never
 * passes for a sign-in, and nobody gets signed out with one.
 */

import { createHmac } from "node:crypto";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  createHttpRouter,
  type HttpRouter,
  type HttpRouterOptions,
} from "@fitzzero/quickdraw-core/server";
import {
  bearerAuth,
  createJWT,
  issueSession,
  type SessionKeys,
} from "@fitzzero/quickdraw-core/server/auth";
import { createCallLimiter } from "@fitzzero/quickdraw-core/server/express";
import type { PrismaClient } from "@project/db";
import type { AppPrincipal } from "../quickdraw.js";
import { logger } from "../utils/logger.js";
import { apiUrl, isDevelopmentEnv } from "./config.js";
import { prismaSessions } from "./sessions.js";

/** Where an agent with a key calls: `{AGENTS_PATH}/boardService/{method}`. */
export const AGENTS_PATH = "/agents";

const PROVIDER = "board-key";
/** What a key begins with, so people and tools can tell one. */
const PREFIX = "board_";
const DAY = 24 * 60 * 60 * 1_000;
const LASTS = 30 * DAY;
const FIELDS = { id: true, userId: true, expiresAt: true } as const;

/**
 * Whether this API takes keys: only one on the developer's own machine. A hosted
 * one is reached over https, also where NODE_ENV says development.
 */
export function takesBoardKeys(): boolean {
  return isDevelopmentEnv() && !apiUrl().startsWith("https:");
}

/** The keys in the session table, and the secret they're signed with. */
function keysOf(prisma: PrismaClient, jwtSecret: string): SessionKeys {
  return {
    sessions: {
      ...prismaSessions(prisma),
      get: (id) => prisma.session.findFirst({ where: { id, provider: PROVIDER }, select: FIELDS }),
    },
    jwtSecret: createHmac("sha256", jwtSecret).update(PROVIDER).digest("hex"),
  };
}

/** Whether nobody has taken this agent's key back since its call came in. */
export async function isStillWelcome(
  { claims, kind }: AppPrincipal,
  prisma: Pick<PrismaClient, "session">,
): Promise<boolean> {
  if (kind !== "board-agent") return true;
  const id = claims?.key;
  return typeof id === "string" && (await prisma.session.count({ where: { id } })) > 0;
}

/** The entrance for agents with a key. */
export function createAgentsRouter(options: {
  readonly dispatcher: HttpRouterOptions["dispatcher"];
  readonly prisma: PrismaClient;
  readonly jwtSecret: string;
}): HttpRouter {
  const check = bearerAuth<AppPrincipal>({
    ...keysOf(options.prisma, options.jwtSecret),
    loadPrincipal: (userId, { id }) => ({
      userId,
      kind: "board-agent",
      serviceAccess: {},
      claims: { key: id },
    }),
  });
  return createHttpRouter<AppPrincipal>({
    dispatcher: options.dispatcher,
    path: AGENTS_PATH,
    rateLimit: createCallLimiter(),
    logger,
    auth: {
      authenticate: async ({ auth: { token } }) => {
        if (typeof token !== "string" || !token.startsWith(PREFIX)) {
          throw new QuickdrawError("UNAUTHENTICATED", "This entrance takes a key for boards");
        }
        const principal = await check(token.slice(PREFIX.length));
        return principal;
      },
    },
  });
}

/**
 * A key for the agents of this person. It's the last one again while that has a
 * day left, because every session of an agent asks for one when it starts.
 */
export async function boardKeyFor(
  userId: string,
  prisma: PrismaClient,
  jwtSecret: string,
): Promise<string> {
  const keys = keysOf(prisma, jwtSecret);
  const last = await prisma.session.findFirst({
    where: { userId, provider: PROVIDER, expiresAt: { gt: new Date(Date.now() + DAY) } },
    orderBy: { expiresAt: "desc" },
    select: FIELDS,
  });
  if (last === null) {
    const { token } = await issueSession(keys, userId, { provider: PROVIDER }, LASTS);
    return PREFIX + token;
  }
  const expiresAt = Math.floor(last.expiresAt.getTime() / 1_000);
  return PREFIX + (await createJWT({ userId, sid: last.id }, keys.jwtSecret, expiresAt));
}
