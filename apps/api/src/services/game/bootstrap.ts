/**
 * Boot-time bootstrap for the global game world.
 *
 * The world row uses a deterministic id (GLOBAL_WORLD_ID) so the API, seed,
 * tests, and clients agree on it without a lookup, and so this upsert is
 * idempotent across restarts and test-database resets.
 */

import type { GameWorld, PrismaClient } from "@project/db";
import type { GameTunables } from "@project/shared";
import {
  DEFINITION_TYPES,
  GLOBAL_WORLD_ID,
  GLOBAL_WORLD_SLUG,
  PARTY_WORLD_KIND,
  SNAKE_TUNABLES_KEY,
} from "@project/shared";
import type { db as appDb } from "../../db.js";
import { qd } from "../../quickdraw.js";

type Db = typeof appDb;

const GLOBAL_WORLD_NAME = "Snake — Global";
const GLOBAL_WORLD_CHAT_TITLE = "🌍 Game Server";

/**
 * Makes the global world and its chat, once: through the tracked client in a
 * unit of work of its own (`qd.run`), before or after `createServer` (before
 * it, the writes reach no one: no socket can be subscribed yet). Ends the
 * parties a previous run left open, first: a server that starts holds no
 * party's host (hosts live in memory), so none of them can be served.
 */
export function ensureGlobalWorld(db: Db): Promise<GameWorld> {
  return qd.run(async () => {
    await db.gameWorld.updateMany({
      where: { kind: PARTY_WORLD_KIND, closedAt: null },
      data: { closedAt: new Date(), code: null },
    });
    const world = await db.gameWorld.upsert({
      where: { id: GLOBAL_WORLD_ID },
      update: {},
      create: {
        id: GLOBAL_WORLD_ID,
        slug: GLOBAL_WORLD_SLUG,
        name: GLOBAL_WORLD_NAME,
      },
    });

    if (world.chatId !== null && world.chatId !== "") {
      // Guard against a dangling chatId (e.g. chat deleted via admin UI)
      const chat = await db.chat.findUnique({
        where: { id: world.chatId },
        select: { id: true },
      });
      if (chat) return world;
    }

    const chat = await db.chat.create({
      data: { title: GLOBAL_WORLD_CHAT_TITLE },
      select: { id: true },
    });

    return db.gameWorld.update({
      where: { id: GLOBAL_WORLD_ID },
      data: { chatId: chat.id },
    });
  });
}

/**
 * A stored tunables object as the sim takes it: {} for anything but an
 * object. Values are sanitized by GameWorldSim.applyTunables.
 */
export function snakeTunablesOf(data: unknown): Partial<GameTunables> {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  return data as Partial<GameTunables>;
}

/**
 * Load snake tunables from the DefinitionService row (seeded; may be
 * admin-edited). Returns {} when absent — the sim falls back to
 * DEFAULT_TUNABLES.
 */
export async function loadSnakeTunables(prisma: PrismaClient): Promise<Partial<GameTunables>> {
  const row = await prisma.definition.findUnique({
    where: { type_key: { type: DEFINITION_TYPES.tunables, key: SNAKE_TUNABLES_KEY } },
    select: { data: true, enabled: true },
  });
  return row?.enabled === true ? snakeTunablesOf(row.data) : {};
}
