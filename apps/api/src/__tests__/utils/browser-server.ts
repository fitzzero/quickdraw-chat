/**
 * The API for one worker of the browser tests (apps/browser-tests): every
 * service and the sign-in routes, put together as index.ts does it, over a
 * database of the worker's own (PGlite, in the test's process). A test can so
 * write rows, act for somebody without a page, refuse a call, and stop the
 * server and start it again on its port, all without the protocol.
 */

import { randomInt } from "node:crypto";
import { createServer as createNetServer } from "node:net";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import type { ErrorCode } from "@fitzzero/quickdraw-core";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { openPgliteFromTemplate, withSavepoints } from "@fitzzero/quickdraw-core/testing/prisma";
import { PrismaClient } from "@project/db";
import {
  resetDatabase,
  seedDemo,
  setTestPrisma,
  testDb,
  testPrisma,
  type DemoRows,
} from "@project/db/testing";
import { isAllowedOrigin } from "../../auth/config.js";
import { createAppAuth, type AppAuth } from "../../auth/index.js";
import { qd, userPrincipal } from "../../quickdraw.js";
import { serviceNames, services } from "../../services/index.js";
import { configureUsers } from "../../services/user/index.js";
import { TEST_TEMPLATE } from "./test-template.js";
// ── quickdraw-game:start ──
import {
  createGameRuntime,
  type GameRuntime,
  type GameRuntimeOptions,
} from "../../services/game/runtime.js";

/** A world without bots: nothing moves in it that a test didn't ask for. */
const QUIET_WORLD: GameRuntimeOptions = { simSeed: 42, tunables: { npcCount: 0 } };
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { boardKeyFor, createAgentsRouter } from "../../auth/board-keys.js";
import { createBoards } from "../../services/board/rooms.js";
import { LEAST } from "../../services/board/weight.js";
import { agentWith } from "./board-agent.js";
import { addThreads } from "./board-threads.js";
import { newerTakesOver, otherServer } from "./other-server.js";
// ── quickdraw-experimental:end ──

type CorsOrigin = (
  from: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void,
) => void;

const silent = (): void => undefined;
/** Errors only: what a test provokes on purpose is refused before a service runs. */
const quietLogger = {
  info: silent,
  warn: silent,
  debug: silent,
  error: (message: string, meta?: unknown) => {
    // oxlint-disable-next-line no-console -- the test's own output is the console
    console.error(`[API] ${message}`, meta ?? "");
  },
  child: () => quietLogger,
};

function serve(app: Express, auth: AppAuth, origin: CorsOrigin) {
  return qd.createServer({
    app,
    services,
    db: testDb,
    logger: quietLogger,
    cors: { origin, credentials: true },
    auth: auth.server,
    // ── quickdraw-game:start ──
    // a party is host mode, which runs over peer links (as in production)
    peers: true,
    // ── quickdraw-game:end ──
  });
}
type Server = ReturnType<typeof serve>;
type Caller = ReturnType<Server["dispatcher"]["caller"]>;

/** What a packet is stopped for, if it is: the answer the page gets instead. */
type Refusal = (event: string, method: unknown) => ErrorCode | undefined;

/**
 * quickdraw asks for a refused row or list again by itself: after about 1, 3, 10 and 30 seconds, or
 * not before the server says. This is the longest it waits, and no test takes that long.
 */
const NOT_BY_ITSELF = { retryAfterMs: 5 * 60_000 };
/** Whether the page gets what was refused by itself afterwards, or only once somebody asks for it. */
type Comes = "by itself" | "when asked";

function methodOf(envelope: unknown): unknown {
  return typeof envelope === "object" && envelope !== null && "m" in envelope
    ? envelope.m
    : undefined;
}
function isReply(value: unknown): value is (answer: unknown) => void {
  return typeof value === "function";
}

/**
 * A free TCP port of this machine. The server keeps it, also after a restart. Whoever opens a
 * connection, as the browsers here do all the time, gets one from 32768 on, so it's none of those.
 */
async function freePort(): Promise<number> {
  const port = randomInt(20_000, 30_000);
  const isFree = await new Promise<boolean>((resolve) => {
    const probe = createNetServer();
    probe.once("error", () => {
      resolve(false);
    });
    probe.listen(port, () => {
      probe.close(() => {
        resolve(true);
      });
    });
  });
  return isFree ? port : freePort();
}

export class BrowserServer {
  // ── quickdraw-game:start ──
  /** The world that runs: a quiet one, or what a game's test gave to `start()`. */
  public game: GameRuntime | null = null;
  // ── quickdraw-game:end ──
  private running: { readonly server: Server; readonly auth: AppAuth } | null = null;
  // ── quickdraw-experimental:start ──
  private boards: ReturnType<typeof createBoards> | null = null;
  /** The open boards have little memory (`giveRoomFor`). */
  private hasLittle = false;
  // ── quickdraw-experimental:end ──
  /** What is refused, and what the page hears beside the code. */
  private readonly refusals = new Map<Refusal, typeof NOT_BY_ITSELF | undefined>();

  private constructor(
    public readonly port: number,
    private readonly closeDatabase: () => Promise<void>,
  ) {}

  /** Opens a database and starts a server on it, which the pages of `webUrl` reach as `apiUrl`. */
  public static async open(urls: { webUrl: string; apiUrl: string }): Promise<BrowserServer> {
    const port = await freePort();
    // The sign-in reads these when it is built. The mock provider's own calls
    // go to the port; everything the browser follows goes to API_URL
    process.env.BACKEND_PORT = String(port);
    process.env.API_URL = urls.apiUrl;
    process.env.CLIENT_URL = urls.webUrl;
    const { PrismaPGlite } = await import("pglite-prisma-adapter");
    const pglite = await openPgliteFromTemplate(TEST_TEMPLATE);
    setTestPrisma(new PrismaClient({ adapter: withSavepoints(new PrismaPGlite(pglite)), log: [] }));
    const opened = new BrowserServer(port, () => pglite.close());
    await opened.start();
    return opened;
  }

  /** Starts the server, on the same port each time. */
  public async start(
    // ── quickdraw-game:start ──
    world: GameRuntimeOptions = QUIET_WORLD,
    // ── quickdraw-game:end ──
  ): Promise<void> {
    const auth = createAppAuth({
      prisma: testPrisma,
      db: testDb,
      serviceNames,
      onRevoke: (userId, sessionId) =>
        server.access.disconnectUser(userId, sessionId === null ? {} : { sessionId }),
    });
    const origin: CorsOrigin = (from, callback) => {
      callback(null, from === undefined || isAllowedOrigin(auth.allowedOrigins, from));
    };
    const app = express();
    app.use(cors({ origin, credentials: true }));
    app.use(cookieParser());
    app.use(express.json({ limit: "100kb" }));
    app.use(auth.routes);
    const server = serve(app, auth, origin);
    configureUsers({ disconnectUser: (userId) => server.access.disconnectUser(userId) });
    server.io.on("connection", (socket) => {
      socket.use((packet, next) => {
        this.pass(packet, next);
      });
    });
    // ── quickdraw-game:start ──
    this.game = createGameRuntime(testDb, world);
    this.game.loop.start();
    // ── quickdraw-game:end ──
    // ── quickdraw-experimental:start ──
    this.boards = createBoards(testDb);
    const { jwtSecret } = auth.keys;
    const { dispatcher } = server;
    app.use(createAgentsRouter({ dispatcher, prisma: testPrisma, jwtSecret }));
    // ── quickdraw-experimental:end ──
    await new Promise<void>((resolve) => {
      server.httpServer.listen(this.port, resolve);
    });
    this.running = { server, auth };
  }

  /** The server goes away, as in a deploy. */
  public async stop(): Promise<void> {
    // ── quickdraw-game:start ──
    this.game?.loop.stop();
    // ── quickdraw-game:end ──
    // ── quickdraw-experimental:start ──
    await this.boards?.close();
    // ── quickdraw-experimental:end ──
    await this.running?.server.close();
    this.running = null;
  }

  public async close(): Promise<void> {
    await this.stop();
    await this.closeDatabase();
  }

  /** What every test starts from: a running server that refuses nothing, and the demo's rows. */
  public async reset(): Promise<DemoRows> {
    this.refusals.clear();
    // ── quickdraw-experimental:start ──
    if (this.hasLittle) await this.stop();
    this.hasLittle = false;
    // ── quickdraw-experimental:end ──
    if (this.running === null) await this.start();
    await resetDatabase();
    return seedDemo(testPrisma);
  }

  /** Calls the server as `userId` without a page: somebody else who writes, invites or deletes. */
  public as(userId: string): Caller {
    return this.current().server.dispatcher.caller(userPrincipal(userId));
  }

  // ── quickdraw-experimental:start ──
  /** From now on and until the next test, only so many small boards have room at a time. Nobody is at one yet. */
  public async giveRoomFor(small: number): Promise<void> {
    await this.boards?.close();
    this.boards = createBoards(testDb, { memory: small * LEAST, comes: 0 });
    this.hasLittle = true;
  }

  /** Somebody has talked a lot beside the drawing of a board. Seven such threads take more than a small board. */
  public async talked(boardId: string, userId: string, threads: number): Promise<void> {
    await addThreads(boardId, userId, threads);
  }

  /** An agent that works for `userId`, with its tools for boards. */
  public agentOf(userId: string): ReturnType<typeof agentWith> {
    const { jwtSecret } = this.current().auth.keys;
    return agentWith({
      api: () => `http://127.0.0.1:${String(this.port)}`,
      key: () => boardKeyFor(userId, testPrisma, jwtSecret),
    });
  }

  /**
   * The middle of a deploy: a newer server runs beside this one, and has drawn on a board. This one
   * can't read all of that. Once `takesOver` is done, only the newer one is left.
   */
  public async newerDraws(
    board: string,
    ...changes: Change[]
  ): Promise<{ readonly takesOver: () => Promise<void> }> {
    await this.boards?.at(board)?.store();
    const newer = await otherServer(board, { isNewer: true });
    await newer.draw(...changes);
    return {
      takesOver: async () => {
        await this.stop();
        await newerTakesOver(board);
        await this.start();
      },
    };
  }
  // ── quickdraw-experimental:end ──

  /** The session cookie's value for a user, as a finished sign-in sets it. */
  public async sessionFor(userId: string): Promise<string> {
    const { token } = await issueSession(this.current().auth.keys, userId, { provider: "test" });
    return token;
  }

  /** Refuses the next call of `method`, once, as when its handler fails. */
  public refuseNext(method: string, code: ErrorCode = "INTERNAL"): void {
    const refusal: Refusal = (event, called) => {
      if (event !== "qd:call" || called !== method) return undefined;
      this.refusals.delete(refusal);
      return code;
    };
    this.refusals.set(refusal, undefined);
  }

  /** No live row can be read until the returned function runs, as when the database is away. */
  public failRows(comes: Comes = "by itself"): () => void {
    return this.refuseAll("qd:sub", comes);
  }

  /** The same for the live lists. */
  public failLists(comes: Comes = "by itself"): () => void {
    return this.refuseAll("qd:col:sub", comes);
  }

  private refuseAll(refused: string, comes: Comes): () => void {
    const refusal: Refusal = (event) => (event === refused ? "INTERNAL" : undefined);
    this.refusals.set(refusal, comes === "when asked" ? NOT_BY_ITSELF : undefined);
    return () => {
      this.refusals.delete(refusal);
    };
  }

  private pass([event, envelope, reply]: unknown[], next: () => void): void {
    for (const [refusal, data] of this.refusals) {
      const code = refusal(String(event), methodOf(envelope));
      if (code !== undefined && isReply(reply)) {
        reply({ ok: false, e: { code, message: "Refused by the test", data } });
        return;
      }
    }
    next();
  }

  private current(): { readonly server: Server; readonly auth: AppAuth } {
    if (this.running === null) throw new Error("the server is stopped");
    return this.running;
  }
}
