/**
 * Bench server bootstrap — the integration-test server recipe
 * (__tests__/utils/app.ts + setup.ts) minus vitest, plus a RUNNING game
 * loop and the ground-truth recorder. PGlite by default (the tick path is
 * DB-free; score writes are fire-and-forget), real PostgreSQL when
 * TEST_DATABASE_URL is set. The bots sign in with the app's own
 * sessions and development credentials (`auth: { userId }`).
 *
 * It isn't `app.build()`: that starts the world with the stored tunables and
 * counts calls against the limits, and a scenario brings its own.
 */

import { PrismaClient } from "@project/db";
import { setTestPrisma, testDb, testPrisma } from "@project/db/testing";
import type { Scenario } from "@project/bench";
import { allowedOriginsFromEnv, jwtSecretFromEnv } from "@fitzzero/quickdraw-core/server/app";
import {
  createGrantsLoader,
  prismaDevCredentials,
  prismaSessions,
  socketAuth,
} from "@fitzzero/quickdraw-core/server/auth";
import {
  createPrismaTestGlobalSetup,
  openPgliteFromTemplate,
  withSavepoints,
} from "@fitzzero/quickdraw-core/testing/prisma";
import { TEST_TEMPLATE } from "../__tests__/utils/test-template.js";
import { qd, userPrincipal } from "../quickdraw.js";
import { serviceNames, services } from "../services/index.js";
import { ensureGlobalWorld } from "../services/game/bootstrap.js";
import { createGameRuntime, type GameRuntime } from "../services/game/runtime.js";
import { createGroundTruthRecorder, type GroundTruthRecorder } from "./ground-truth.js";

export interface BenchServer {
  port: number;
  game: GameRuntime;
  recorder: GroundTruthRecorder;
  /** bot name → user id, one distinct user per bot (rate limits key by user) */
  users: Map<string, string>;
  stop: () => Promise<void>;
}

let dbReady = false;
let pgliteClose: (() => Promise<void>) | null = null;

/** Build/reuse the migrated test-database template, then connect. Once per process. */
async function ensureDatabase(): Promise<void> {
  if (dbReady) return;

  const setup = createPrismaTestGlobalSetup({
    ...TEST_TEMPLATE,
    templateDbName: "quickdraw_chat_test",
    workerCount: 1,
  });
  await setup();

  if (process.env.TEST_DATABASE_URL === undefined || process.env.TEST_DATABASE_URL === "") {
    const { PrismaPGlite } = await import("pglite-prisma-adapter");
    const pglite = await openPgliteFromTemplate(TEST_TEMPLATE);
    // withSavepoints, as the tests' client (setup.ts)
    setTestPrisma(new PrismaClient({ adapter: withSavepoints(new PrismaPGlite(pglite)), log: [] }));
    pgliteClose = () => pglite.close();
  }
  dbReady = true;
}

export interface BenchServerOptions {
  /** The port to listen on; default any free one. The session checks restart on the same one. */
  readonly port?: number;
}

export async function startBenchServer(
  scenario: Scenario,
  options: BenchServerOptions = {},
): Promise<BenchServer> {
  await ensureDatabase();

  const users = new Map<string, string>();
  for (const spec of scenario.clients) {
    const user = await testPrisma.user.upsert({
      where: { email: `${spec.name}@bench.local` },
      update: {},
      create: { email: `${spec.name}@bench.local`, name: spec.name },
      select: { id: true },
    });
    users.set(spec.name, user.id);
  }

  const recorder = createGroundTruthRecorder();

  // Benchmarks measure timing — keep the hot path free of console I/O
  const silent = (): void => undefined;
  const silentLogger = {
    info: silent,
    warn: silent,
    error: (message: string, meta?: unknown) => {
      console.error(`[ERROR] ${message}`, meta ?? "");
    },
    debug: silent,
    child: () => silentLogger,
  };

  // Real browsers connect (Tier 2's pages, from the web dev server): CLIENT_URL
  // and localhost
  const allowedOrigins = allowedOriginsFromEnv();
  const server = qd.createServer({
    services,
    db: testDb,
    logger: silentLogger,
    cors: { origin: allowedOrigins, credentials: true },
    auth: {
      authenticate: socketAuth({
        sessions: prismaSessions(testPrisma),
        jwtSecret: jwtSecretFromEnv(),
        allowedOrigins,
        // bots sign in with development credentials (auth.userId)
        devCredentials: prismaDevCredentials(testPrisma, userPrincipal),
        loadPrincipal: userPrincipal,
      }),
      loadServiceAccess: createGrantsLoader({ prisma: testPrisma, serviceNames }),
    },
    // as the API counts its calls, so the bench measures that too
    callStats: { top: 200 },
    // a party is host mode, which runs over peer links (the session checks' party)
    peers: true,
  });
  await ensureGlobalWorld(testDb);
  // anyone in the world's room keeps it running; a bot whose socket left the
  // world leaves the sim (the game service's onRoomLeave), as a player does
  const game = createGameRuntime(testDb, {
    simSeed: scenario.seed,
    tunables: scenario.tunables ?? {},
    onTick: recorder.onTick,
  });
  recorder.seedFood(game.sim.keyframe());
  await new Promise<void>((resolvePort) => {
    server.httpServer.listen(options.port ?? 0, () => {
      resolvePort();
    });
  });
  const address = server.httpServer.address();
  if (address === null || typeof address === "string") {
    throw new Error("the bench server has no port");
  }
  const { port } = address;

  game.loop.start();

  return {
    port,
    game,
    recorder,
    users,
    stop: async () => {
      game.loop.stop();
      await server.close();
    },
  };
}

/** Final cleanup for a bench process (PGlite handle). */
export async function shutdownBenchDatabase(): Promise<void> {
  if (pgliteClose) await pgliteClose();
  pgliteClose = null;
  dbReady = false;
}
