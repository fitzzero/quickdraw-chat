/**
 * The API's test app: every service on quickdraw's own test server
 * (`createTestApp`), over the worker's database through the tracked client
 * (`testDb`), so writes send the frames production sends. A socket from
 * `app.connect(user(userId))` and a caller from `app.as(user(userId))` act
 * for that user with their grants from the production loader
 * (User.serviceAccess over SERVICE_DEFAULT_ACCESS, see setup.ts), read at
 * each call.
 */

import type { Express } from "express";
import type { CollectionSubscribeReply, EntitySubscribeReply } from "@fitzzero/quickdraw-core";
import {
  createTestApp,
  emitWithAck,
  type TestApp,
  type TestConnection,
} from "@fitzzero/quickdraw-core/testing";
import { testDb, testPrisma } from "@project/db/testing";
import { createGrantsLoader } from "../../auth/grants.js";
import { agentPrincipal, userPrincipal, type AppPrincipal } from "../../quickdraw.js";
import { serviceNames, services } from "../../services/index.js";
import { configurePush, type PushServiceOptions } from "../../services/push-subscription/index.js";
import { configureUsers } from "../../services/user/index.js";
// ── quickdraw-game:start ──
import { createGameRuntime } from "../../services/game/runtime.js";
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import { createBoards } from "../../services/board/rooms.js";
// ── quickdraw-experimental:end ──

export type ApiTestApp = TestApp<typeof services>;
export type ApiConnection = TestConnection<typeof services>;

/**
 * A test principal: the person `userId`, as every sign-in labels one
 * (`kind: "user"`). The app's services admit only principals of a kind, so
 * one without it is refused everywhere.
 */
export function user(userId: string): AppPrincipal {
  return userPrincipal(userId);
}

/** A test principal: an agent acting for `userId`, as the MCP server labels its callers. */
export function agent(userId: string): AppPrincipal {
  return agentPrincipal(userId);
}

/** A user's grants, as the server loads them for their sockets. */
const loadServiceAccess = createGrantsLoader({ prisma: testPrisma, serviceNames });

export interface StartOptions {
  /** Push transport and online check (default: no sends). */
  readonly push?: PushServiceOptions;
  /** An Express app with the test's own routes, served by the test server. */
  readonly app?: Express;
  // ── quickdraw-experimental:start ──
  /** When boards are stored, and how long one stays open (default: as in production). */
  readonly boards?: Parameters<typeof createBoards>[1];
  // ── quickdraw-experimental:end ──
}

/** Starts the API's services on a test server; close it with `app.close()`. */
export async function startTestApp(options: StartOptions = {}): Promise<ApiTestApp> {
  configurePush(options.push ?? {});
  const app = await createTestApp({
    services,
    db: testDb,
    ...(options.app ? { app: options.app } : {}),
    // N+1 reads, unbounded reads and nested writes in a call fail the test
    strictWarnings: true,
    auth: { loadServiceAccess, serviceAccessSource: { model: "user", column: "serviceAccess" } },
    // ── quickdraw-game:start ──
    // a party is host mode, which runs over peer links (as in production)
    peers: true,
    // ── quickdraw-game:end ──
  });
  // a deleted user's open sockets end, as in production
  configureUsers({ disconnectUser: (userId) => app.server.access.disconnectUser(userId) });
  // ── quickdraw-game:start ──
  // Fixed seed for deterministic spawns; NPCs off (tests assert exact player
  // sets); the loop is never started (tests drive loop.tickOnce())
  createGameRuntime(testDb, { simSeed: 42, tunables: { npcCount: 0 } });
  // ── quickdraw-game:end ──
  // ── quickdraw-experimental:start ──
  // Boards of its own, as every server has, and they stop as in index.ts
  const boards = createBoards(testDb, options.boards);
  const server = { ...app };
  app.close = async () => {
    await boards.close();
    await server.close();
  };
  // ── quickdraw-experimental:end ──
  return app;
}

/** Subscribes a socket to one row of a service (`qd:sub`): the row, or why it was refused. */
export async function subscribeEntity(
  connection: ApiConnection,
  service: string,
  id: string,
): Promise<EntitySubscribeReply> {
  return emitWithAck<EntitySubscribeReply>(connection.socket, "qd:sub", {
    s: service,
    ids: [id],
  });
}

/**
 * Opens one scope of a collection over a socket (`qd:col:sub`): its first
 * page, or why it was refused. `Item` names the collection's item type.
 */
export async function subscribeScope<Item = unknown>(
  connection: ApiConnection,
  service: string,
  collection: string,
  scope: string,
  page: { readonly limit?: number; readonly cursor?: string } = {},
): Promise<CollectionSubscribeReply<Item>> {
  return emitWithAck<CollectionSubscribeReply<Item>>(connection.socket, "qd:col:sub", {
    s: service,
    c: collection,
    scope,
    ...page,
  });
}
