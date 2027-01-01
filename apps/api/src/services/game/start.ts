/**
 * The game of a running server: the world, its loop and the parties' clean-up.
 * `app.ts` starts it once the server is there and before anybody comes in, and
 * it stops when the server closes.
 */

import type { Server } from "node:http";
import type { PrismaClient } from "@project/db";
import { DEFAULT_TUNABLES, DEFINITION_TYPES, SNAKE_TUNABLES_KEY } from "@project/shared";
import type { db as appDb } from "../../db.js";
import { logger } from "../../utils/logger.js";
import { onChanged } from "../definition/index.js";
import { ensureGlobalWorld, loadSnakeTunables, snakeTunablesOf } from "./bootstrap.js";
import { deleteExpiredParties } from "./party.js";
import { activeGameRuntime, createGameRuntime } from "./runtime.js";

const HOUR = 60 * 60 * 1_000;

/**
 * Ended parties go a day after they ended, with their chats (rows, chat, messages
 * and memberships, through the tracked client). By a timer of its own: there's no
 * database in the tick path (game-patterns.md).
 */
async function cleanupEndedParties(db: typeof appDb): Promise<void> {
  try {
    const count = await deleteExpiredParties(db);
    if (count > 0) logger.info("Deleted ended parties", { count });
  } catch (error) {
    logger.error("Party cleanup failed", { error });
  }
}

export async function startGame(
  httpServer: Server,
  { db, prisma }: { readonly db: typeof appDb; readonly prisma: PrismaClient },
): Promise<void> {
  // The global world and its chat, made once
  await ensureGlobalWorld(db);
  // The authoritative snake sim, with the stored tunables; anyone in the world's
  // room (spectators too) keeps it running
  const game = createGameRuntime(db, { tunables: await loadSnakeTunables(prisma) });
  // The loop ticks the sim: snapshots on the world stream, deaths and the
  // leaderboard to the world's room
  game.loop.start();

  // Admin edits to the snake tunables hot-reload the running sim; a deleted or
  // disabled row puts the defaults back, as the next start would. The running sim
  // is the one built last: the browser tests put their own in this one's place
  const offChanged = onChanged(({ type, key, data }) => {
    if (type !== DEFINITION_TYPES.tunables || key !== SNAKE_TUNABLES_KEY) return;
    const runtime = activeGameRuntime();
    if (runtime === undefined) return;
    runtime.sim.applyTunables(data === null ? DEFAULT_TUNABLES : snakeTunablesOf(data));
    logger.info("Applied updated snake tunables from definition edit");
  });

  // Done before the server listens, so it never outlives a server that closes soon
  await cleanupEndedParties(db);
  const timer = setInterval(() => void cleanupEndedParties(db), HOUR);
  timer.unref();
  httpServer.once("close", () => {
    offChanged();
    clearInterval(timer);
    game.loop.stop();
  });
}
