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
 *
 * On a developer's own machine the MCP server makes a key by itself
 * (`boardKeyFor`). At a test site a person makes one and takes it to the machine
 * of their agent (`newBoardKey`).
 */

import { createHmac } from "node:crypto";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  createHttpRouter,
  type HttpRouter,
  type HttpRouterOptions,
} from "@fitzzero/quickdraw-core/server";
import { apiUrl, isDevelopmentEnv, jwtSecretFromEnv } from "@fitzzero/quickdraw-core/server/app";
import {
  bearerAuth,
  createJWT,
  issueSession,
  prismaSessions,
  type SessionKeys,
} from "@fitzzero/quickdraw-core/server/auth";
import { createCallLimiter } from "@fitzzero/quickdraw-core/server/express";
import type { PrismaClient } from "@project/db";
import type { AppPrincipal } from "../../quickdraw.js";
import { logger } from "../../utils/logger.js";

/** Where an agent with a key calls: `{AGENTS_PATH}/boardService/{method}`. */
export const AGENTS_PATH = "/agents";

const PROVIDER = "board-key";
/** What a key begins with, so people and tools can tell one. */
const PREFIX = "board_";
const MINUTE = 60 * 1_000;
const DAY = 24 * 60 * MINUTE;
const LASTS = 30 * DAY;
/** So many keys one person can have at once. */
const MOST = 5;
const FIELDS = { id: true, userId: true, expiresAt: true } as const;

/**
 * Whether this API takes keys: one on the developer's own machine, or a test site
 * with BOARD_KEYS=on. A hosted one is reached over https, also where NODE_ENV says
 * development.
 */
export function takesBoardKeys(): boolean {
  if (!isDevelopmentEnv()) return false;
  return process.env.BOARD_KEYS === "on" || !apiUrl().startsWith("https:");
}

/**
 * Why the API must not start with this BOARD_KEYS, or `null`. In production
 * somebody has set it by mistake, and a server that only ignored it would never
 * tell them.
 */
export function boardKeysProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const { BOARD_KEYS: set = "", NODE_ENV } = env;
  if (set === "") return null;
  if (set !== "on") return `BOARD_KEYS can only be "on", or left out, not "${set}"`;
  if (isDevelopmentEnv(env)) return null;
  return `BOARD_KEYS=on lets agents in with a key, which only a test site may do: it needs NODE_ENV=development (NODE_ENV is ${NODE_ENV ?? "unset"})`;
}

/** Where keys are stored: in `sessions`, and in `board_keys` what their person calls them. */
type Store = Pick<PrismaClient, "session" | "boardKey">;

/** The keys in the session table, and the secret they're signed with. */
function keysOf(prisma: Pick<Store, "session">, jwtSecret: string): SessionKeys {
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

/**
 * Notes when each key was used last. To the minute is enough, or every call of an
 * agent would write.
 */
function newNotes(prisma: Pick<Store, "boardKey">): (key: string) => void {
  const noted = new Set<string>();
  return (id) => {
    if (noted.has(id)) return;
    noted.add(id);
    setTimeout(() => noted.delete(id), MINUTE).unref();
    // Many, because one that an agent made by itself has no row there
    // oxlint-disable-next-line quickdraw/no-untracked-write -- no page watches when a key was used last
    prisma.boardKey
      .updateMany({ where: { id }, data: { lastUsedAt: new Date() } })
      .catch((error: unknown) => {
        logger.warn("Couldn't note that a key for boards was used", { error });
      });
  };
}

/** The entrance for agents with a key. */
export function createAgentsRouter(options: {
  readonly dispatcher: HttpRouterOptions["dispatcher"];
  readonly prisma: PrismaClient;
  readonly jwtSecret: string;
}): HttpRouter {
  const note = newNotes(options.prisma);
  const check = bearerAuth<AppPrincipal>({
    ...keysOf(options.prisma, options.jwtSecret),
    loadPrincipal: (userId, { id }) => {
      note(id);
      return { userId, kind: "board-agent", serviceAccess: {}, claims: { key: id } };
    },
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
 * A key for the agents of this person on this machine. It's the last one again while
 * that has a day left, because every session of an agent asks for one when it starts.
 * One with a name is somewhere else, and stays what its person made it for.
 */
export async function boardKeyFor(
  userId: string,
  prisma: PrismaClient,
  jwtSecret: string,
): Promise<string> {
  const keys = keysOf(prisma, jwtSecret);
  const last = await prisma.session.findFirst({
    where: {
      ...{ userId, provider: PROVIDER, boardKey: null },
      expiresAt: { gt: new Date(Date.now() + DAY) },
    },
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

/**
 * The keys of this person, the newest first, and nothing that opens anything. And
 * the address that belongs to them, or null when this server takes none.
 */
export async function listBoardKeys(userId: string, db: Store) {
  const rows = await db.session.findMany({
    where: { userId, provider: PROVIDER, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      boardKey: { select: { name: true, lastUsedAt: true } },
    },
    take: 100,
  });
  const keys = rows.map(({ id, createdAt, expiresAt, boardKey }) => ({
    id,
    name: boardKey?.name ?? null,
    createdAt: createdAt.toISOString(),
    lastUsedAt: boardKey?.lastUsedAt?.toISOString() ?? null,
    expiresAt: expiresAt.toISOString(),
  }));
  return { api: takesBoardKeys() ? apiUrl() : null, keys };
}

/** Makes a key that this person takes to another machine, with its address. Only this answer has it. */
export async function newBoardKey(
  { userId, name }: { readonly userId: string; readonly name: string },
  db: Store,
): Promise<{ api: string; key: string }> {
  if (!takesBoardKeys()) {
    throw new QuickdrawError("CONFLICT", "This server takes no keys for boards");
  }
  const where = { userId, provider: PROVIDER, expiresAt: { gt: new Date() } };
  if ((await db.session.count({ where })) >= MOST) {
    throw new QuickdrawError(
      "CONFLICT",
      `You have ${String(MOST)} keys already. Take one back, and there's room for another`,
    );
  }
  const keys = keysOf(db, jwtSecretFromEnv());
  const { session, token } = await issueSession(keys, userId, { provider: PROVIDER }, LASTS);
  await db.boardKey.create({ data: { id: session.id, name } });
  return { api: apiUrl(), key: PREFIX + token };
}

/** Takes a key of this person back. Nothing happens when it has gone already. */
export async function takeBoardKeyBack(
  { userId, id }: { readonly userId: string; readonly id: string },
  db: Pick<Store, "session">,
): Promise<void> {
  await db.session.deleteMany({ where: { id, userId, provider: PROVIDER } });
}
