// The game on 5.0: its methods in process, and its realtime half over real
// protocol 5 sockets (the world's room, the input channel, the world stream,
// the world's events, players anchored on their sockets, spectators) and the
// admin kit.
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from "vitest";
import { QuickdrawError, type EventPayloadOf } from "@fitzzero/quickdraw-core";
import {
  describeAccessMatrix,
  emitWithAck,
  eventFrames,
  expectBudget,
  streamFrames,
} from "@fitzzero/quickdraw-core/testing";
import { testDb, testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import type {
  GameBootstrap,
  GameInput,
  PackedWorldItem,
  SnakeState,
  WorldSnapshot,
} from "@project/shared";
import {
  FoodTracker,
  GAME_FOOD_WINDOW,
  GAME_INPUT_FRAMES_MAX,
  GAME_TICK_RATE,
  GLOBAL_WORLD_ID,
  GLOBAL_WORLD_ROOM,
  GLOBAL_WORLD_SLUG,
  SnapshotDecoder,
  gameContract,
  worldSnapshotSchema,
} from "@project/shared";
import { ensureGlobalWorld } from "../../services/game/bootstrap.js";
import { gameService } from "../../services/game/index.js";
import { gameRuntime, persistScore } from "../../services/game/runtime.js";
import { qd } from "../../quickdraw.js";
import { createTestUser } from "../factories/user-factory.js";
import {
  startTestApp,
  subscribeScope,
  user,
  type ApiConnection,
  type ApiTestApp,
} from "../utils/app.js";

const WORLD = { worldId: GLOBAL_WORLD_ID };

type Users = Awaited<ReturnType<typeof seedTestUsers>>;

let app: ApiTestApp;
let users: Users;
/** The sockets a test opened: closed after it, so none stays in the world's room. */
let opened: ApiConnection[] = [];

/** Assert-and-narrow: fails the test instead of using non-null assertions. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Expected value to be defined");
  return value;
}

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  await ensureGlobalWorld(testDb);
  // Nobody plays at the start of a test (the sim outlives a database reset)
  const runtime = gameRuntime(testDb);
  for (const userId of runtime.playingUsers) {
    runtime.sim.removePlayer(userId);
  }
  runtime.playingUsers.clear();
});

afterEach(async () => {
  for (const connection of opened) connection.close();
  opened = [];
  // Every socket has left the world's room (the server heard the disconnects)
  await vi.waitFor(() => {
    expect(app.server.rooms.size(GLOBAL_WORLD_ROOM)).toBe(0);
  });
});

function as(userId: string): ReturnType<ApiTestApp["as"]> {
  return app.as(user(userId));
}

/** A real protocol 5 socket acting for `userId` (anonymous for `null`). */
async function connect(userId: string | null): Promise<ApiConnection> {
  const connection = await app.connect(userId === null ? null : user(userId));
  opened.push(connection);
  return connection;
}

/** A socket that joined the game: it is in the world's room, and its user plays. */
async function joined(
  userId: string,
): Promise<{ socket: ApiConnection; bootstrap: GameBootstrap }> {
  const socket = await connect(userId);
  return { socket, bootstrap: await socket.call.gameService.joinGame(WORLD) };
}

/** One message on the input channel: `qd:ch`, never answered. */
function sendInput(connection: ApiConnection, payload: unknown): void {
  connection.socket.emit("qd:ch", ["gameService", "input", payload]);
}

/** One input frame, heading along +x unless told otherwise. */
function frame(seq: number, dx = 1, dy = 0): GameInput {
  return { seq, dx, dy, boost: false };
}

/** Resolves once the server read everything the socket sent before (a socket's events keep their order). */
async function settled(connection: ApiConnection): Promise<void> {
  await connection.call.gameService.getWorld({ slug: GLOBAL_WORLD_SLUG });
}

/** Each socket's world stream decoder: snapshots name players by the stream's id table. */
const decoders = new WeakMap<ApiConnection, SnapshotDecoder>();

function decoderOf(connection: ApiConnection): SnapshotDecoder {
  let decoder = decoders.get(connection);
  if (decoder === undefined) decoders.set(connection, (decoder = new SnapshotDecoder()));
  return decoder;
}

/** A packed snapshot's tick, read without a table (a decoder of its own). */
function tickOf(item: PackedWorldItem): number {
  return new SnapshotDecoder().decode(item.b).tick;
}

/** Subscribes the socket to the world stream; answers the seed, decoded. */
async function subscribeWorld(connection: ApiConnection): Promise<WorldSnapshot[]> {
  const reply = await emitWithAck<{ ok: boolean; seed?: PackedWorldItem[] }>(
    connection.socket,
    "qd:stream:sub",
    { s: "gameService", stream: "world", scope: GLOBAL_WORLD_ID },
  );
  expect(reply.ok).toBe(true);
  return (reply.seed ?? []).map((item) => decoderOf(connection).decode(item.b));
}

/** Runs one tick of the world; answers the packed item `connection` received on the world stream. */
async function tickToItem(connection: ApiConnection): Promise<PackedWorldItem> {
  const tick = must(gameRuntime(testDb).loop.tickOnce()).snapshot.tick;
  const { data } = await app.frames.waitFor({
    ...streamFrames(gameContract, "world", (item) => tickOf(item) === tick, GLOBAL_WORLD_ID),
    socketId: connection.socket.id,
  });
  return data[3];
}

/** Runs one tick of the world; answers the snapshot `connection` received, decoded. */
async function tickTo(connection: ApiConnection): Promise<WorldSnapshot> {
  return decoderOf(connection).decode((await tickToItem(connection)).b);
}

/** The next `event` of the world `connection` receives (one received already counts). */
async function worldEvent<K extends "playerJoined" | "playerLeft" | "death" | "leaderboard">(
  connection: ApiConnection,
  event: K,
  match: (payload: EventPayloadOf<typeof gameContract, K>) => boolean,
): Promise<EventPayloadOf<typeof gameContract, K>> {
  const { data } = await app.frames.waitFor({
    ...eventFrames(gameContract, event, match),
    socketId: connection.socket.id,
  });
  return data[2];
}

describe("GameService", () => {
  it("joins: answers the full bootstrap and adds the player to the world chat", async () => {
    const bootstrap = await as(users.regular.id).gameService.joinGame(WORLD);

    expect(bootstrap.worldId).toBe(GLOBAL_WORLD_ID);
    expect(bootstrap.tickRate).toBe(GAME_TICK_RATE);
    expect(bootstrap.you.id).toBe(users.regular.id);
    expect(bootstrap.players.map((p) => p.id)).toContain(users.regular.id);
    expect(bootstrap.snaps.map((s) => s.id)).toContain(users.regular.id);
    expect(bootstrap.food.length).toBeGreaterThan(0);
    expect(bootstrap.bounds.w).toBeGreaterThan(0);
    expect(bootstrap.chatId).toBeTruthy();

    const member = await testPrisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: must(bootstrap.chatId), userId: users.regular.id } },
    });
    expect(member?.level).toBe("Read");
  });

  it("answers the second joiner a bootstrap with both players", async () => {
    await as(users.regular.id).gameService.joinGame(WORLD);
    const second = await as(users.moderator.id).gameService.joinGame(WORLD);
    expect(second.players.map((p) => p.id)).toEqual(
      expect.arrayContaining([users.regular.id, users.moderator.id]),
    );
  });

  it("leaveGame takes the player out of the sim", async () => {
    const player = as(users.moderator.id);
    await player.gameService.joinGame(WORLD);
    expect(gameRuntime(testDb).sim.hasPlayer(users.moderator.id)).toBe(true);

    expect(await player.gameService.leaveGame(WORLD)).toEqual({ ok: true });
    expect(gameRuntime(testDb).sim.hasPlayer(users.moderator.id)).toBe(false);
  });

  it("getWorld is public and answers the world by its slug", async () => {
    const world = await app.as(null).gameService.getWorld({ slug: "global" });
    expect(world?.id).toBe(GLOBAL_WORLD_ID);
    expect(world?.chatId).toBeTruthy();
  });

  it("refuses an unknown world with NOT_FOUND", async () => {
    await expect(as(users.regular.id).gameService.joinGame({ worldId: "nope" })).rejects.toEqual(
      new QuickdrawError("NOT_FOUND", "Unknown world"),
    );
  });
});

describe("GameService access matrix", () => {
  it("admits each method's callers", async () => {
    // a signed-in player (no grant) and a holder of a service-wide Admin grant
    const gameAdmin = await createTestUser({ serviceAccess: { gameService: "Admin" } });
    await describeAccessMatrix(app, {
      service: gameService,
      principals: { player: user(users.regular.id), gameAdmin: user(gameAdmin.id) },
      cases: [
        { method: "watchWorld", input: WORLD, allow: ["player", "gameAdmin", "anonymous"] },
        {
          method: "getWorld",
          input: { slug: GLOBAL_WORLD_SLUG },
          allow: ["player", "gameAdmin", "anonymous"],
        },
        { method: "getHighScores", input: WORLD, allow: ["player", "gameAdmin", "anonymous"] },
        { method: "joinGame", input: WORLD, allow: ["player", "gameAdmin"] },
        { method: "respawn", input: WORLD, allow: ["player", "gameAdmin"] },
        { method: "getMyBest", input: WORLD, allow: ["player", "gameAdmin"] },
        { method: "leaveGame", input: WORLD, allow: ["player", "gameAdmin"] },
        { method: "adminList", input: {}, allow: ["gameAdmin"] },
        { method: "adminGet", input: { id: GLOBAL_WORLD_ID }, allow: ["gameAdmin"] },
        {
          method: "adminUpdate",
          input: { id: GLOBAL_WORLD_ID, data: { name: "Snake (renamed in the matrix)" } },
          allow: ["gameAdmin"],
        },
        { method: "adminMeta", input: {}, allow: ["gameAdmin"] },
        { method: "adminSubscribers", input: { id: GLOBAL_WORLD_ID }, allow: ["gameAdmin"] },
        { method: "adminReemit", input: { id: GLOBAL_WORLD_ID }, allow: ["gameAdmin"] },
      ],
    });
  });
});

describe("GameService budgets", () => {
  it("costs a fixed number of statements for a player's first join over a socket", async () => {
    // a first join pays one-time reads
    await (await connect(users.moderator.id)).call.gameService.joinGame(WORLD);
    const player = await connect(users.regular.id);

    await expectBudget(() => player.call.gameService.joinGame(WORLD), { name: "join the world" });
    expect(gameRuntime(testDb).sim.hasPlayer(users.regular.id)).toBe(true);
  });
});

describe("GameService spectating and scores", () => {
  it("watchWorld answers the bootstrap without spawning, and adds the world chat", async () => {
    const before = gameRuntime(testDb).sim.playerCount();
    const world = await as(users.regular.id).gameService.watchWorld(WORLD);

    expect(gameRuntime(testDb).sim.playerCount()).toBe(before);
    expect(world.snaps.map((s) => s.id)).not.toContain(users.regular.id);
    // Spectators get world-chat membership (the overlay works pre-join)
    const membership = await testPrisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: must(world.chatId), userId: users.regular.id } },
    });
    expect(membership?.level).toBe("Read");
  });

  it("watchWorld is public: an anonymous visitor gets the world", async () => {
    const world = await app.as(null).gameService.watchWorld(WORLD);
    expect(world.chatId).toBeTruthy();
    expect(gameRuntime(testDb).sim.playerCount()).toBe(0);
  });

  it("getMyBest answers 0 without a score and the stored best with one", async () => {
    const player = as(users.regular.id);
    expect(await player.gameService.getMyBest(WORLD)).toEqual({ bestLength: 0 });

    await testPrisma.gameScore.create({
      data: { worldId: GLOBAL_WORLD_ID, userId: users.regular.id, bestLength: 42 },
    });
    expect(await player.gameService.getMyBest(WORLD)).toEqual({ bestLength: 42 });
  });

  /** An anonymous socket watching the game's service topic, as the score queries do. */
  async function topicWatcher(): Promise<ApiConnection> {
    const watcher = await connect(null);
    const watched = await emitWithAck<{ ok: boolean }>(watcher.socket, "qd:watch", {
      s: "gameService",
      topic: "service",
    });
    expect(watched.ok).toBe(true);
    return watcher;
  }

  it("a stored score changes the service topic the score queries watch, open to anyone", async () => {
    // getHighScores and getMyBest watch { service: ["gameScore"] }; watchAccess opens it to anyone
    const watcher = await topicWatcher();

    // a score written as the game stores one after a death (GameScore is in
    // gameService's `writes`, so the write changes its topic)
    await qd.run(async () => {
      await testDb.gameScore.create({
        data: { worldId: GLOBAL_WORLD_ID, userId: users.regular.id, bestLength: 12 },
      });
    });

    const { data } = await app.frames.waitFor({
      event: "qd:changed",
      socketId: watcher.socket.id,
    });
    // the model the flush wrote, which the score queries' narrowed watch names
    expect(data.models).toEqual(["gameScore"]);
  });

  it("a user's delete removes their score, which changes the topic the score queries watch", async () => {
    const doomed = await createTestUser();
    await testPrisma.gameScore.create({
      data: { worldId: GLOBAL_WORLD_ID, userId: doomed.id, bestLength: 30 },
    });
    const watcher = await topicWatcher();

    await as(users.admin.id).userService.adminDelete({ id: doomed.id });

    const { data } = await app.frames.waitFor({
      event: "qd:changed",
      socketId: watcher.socket.id,
      where: ({ data: changed }) => changed.models?.includes("gameScore") === true,
    });
    expect(data.models).toContain("gameScore");
    expect(await testPrisma.gameScore.count({ where: { userId: doomed.id } })).toBe(0);
  });

  it("an edit of a world row changes the topic for the world, which the score queries skip", async () => {
    const gameAdmin = await createTestUser({ serviceAccess: { gameService: "Admin" } });
    const watcher = await topicWatcher();

    await as(gameAdmin.id).gameService.adminUpdate({
      id: GLOBAL_WORLD_ID,
      data: { name: "Snake — Renamed" },
    });

    const { data } = await app.frames.waitFor({
      event: "qd:changed",
      socketId: watcher.socket.id,
    });
    // a client's watch narrowed to gameScore reads nothing again for it
    expect(data.models).toEqual(["gameWorld"]);
  });

  it("getHighScores is public, ordered, limited, and joins user info", async () => {
    await testPrisma.gameScore.createMany({
      data: [
        { worldId: GLOBAL_WORLD_ID, userId: users.regular.id, bestLength: 10 },
        { worldId: GLOBAL_WORLD_ID, userId: users.moderator.id, bestLength: 30 },
        { worldId: GLOBAL_WORLD_ID, userId: users.admin.id, bestLength: 20 },
      ],
    });

    const scores = await app.as(null).gameService.getHighScores({ ...WORLD, limit: 2 });
    expect(scores.map((s) => s.bestLength)).toEqual([30, 20]);
    expect(scores[0]?.name).toBeTruthy();
    expect(scores[0]?.isGuest).toBe(false);
  });

  it("never stores a score for an NPC's death", async () => {
    // Force NPCs on in a cramped world, run ticks until an NPC dies, then
    // confirm nothing was persisted for npc ids.
    const runtime = gameRuntime(testDb);
    runtime.sim.applyTunables({ npcCount: 3, worldWidth: 450, worldHeight: 450 });
    try {
      await as(users.regular.id).gameService.joinGame(WORLD);

      let sawNpcDeath = false;
      for (let i = 0; i < 3000 && !sawNpcDeath; i++) {
        const result = runtime.loop.tickOnce();
        if (result?.deaths.some((d) => d.id.startsWith("npc-")) === true) sawNpcDeath = true;
      }
      expect(sawNpcDeath).toBe(true);
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });

      const npcScores = await testPrisma.gameScore.findMany({
        where: { userId: { startsWith: "npc-" } },
      });
      expect(npcScores).toHaveLength(0);
    } finally {
      runtime.sim.applyTunables({ npcCount: 0, worldWidth: 2400, worldHeight: 2400 });
    }
  });

  it("sends a death to the world's room naming the snake it ran into, and what of it", async () => {
    const { socket: watcher, bootstrap } = await joined(users.regular.id);
    await joined(users.moderator.id);
    // The regular user's body along y = 500, the moderator's head 14 px below
    // it, heading up into it (the sim's own snakes): neither client has sent
    // a frame, so the tick judges this geometry
    const { sim, loop } = gameRuntime(testDb);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the sim's snakes are private (untyped in its built declarations) and nothing public places one: the test sets two by hand
    const { players } = sim as unknown as { players: Map<string, SnakeState> };
    const wall = must(players.get(users.regular.id));
    wall.head = { x: 580, y: 500 };
    wall.dir = { x: 1, y: 0 };
    wall.path = Array.from({ length: 12 }, (_, i) => ({ x: 481 + i * 9, y: 500 }));
    const rammer = must(players.get(users.moderator.id));
    rammer.head = { x: 500, y: 514 };
    rammer.dir = { x: 0, y: -1 };
    rammer.path = [{ ...rammer.head }];

    loop.tickOnce();
    const death = await worldEvent(watcher, "death", (d) => d.id === users.moderator.id);
    expect(death).toEqual({
      id: users.moderator.id,
      len: 10,
      by: { id: users.regular.id, name: bootstrap.you.name },
      contact: "body",
    });
    expect(sim.isAlive(users.regular.id)).toBe(true);
    // the run's best is stored off the tick path: wait for it, so it lands in this test
    await vi.waitFor(async () => {
      const stored = await testPrisma.gameScore.findUnique({
        where: { worldId_userId: { worldId: GLOBAL_WORLD_ID, userId: users.moderator.id } },
      });
      expect(stored?.bestLength).toBe(10);
    });
  });
});

describe("what changes the game's topic and the world chat's lists", () => {
  /** Lets any flush the steps before set off land (a stray frame would arrive by then). */
  async function settle(): Promise<void> {
    await new Promise((resolve) => {
      setTimeout(resolve, 150);
    });
  }

  it("only a stored new best changes the topic the scores watch (GAME-TOPIC)", async () => {
    const watcher = await connect(null);
    const watched = await emitWithAck<{ ok: boolean }>(watcher.socket, "qd:watch", {
      s: "gameService",
      topic: "service",
    });
    expect(watched.ok).toBe(true);
    const ada = await createTestUser({ name: "Ada" });
    const bo = await createTestUser({ name: "Bo" });
    const adaSocket = await connect(ada.id);
    app.frames.clear();

    // the first watch writes the world chat's membership (the chat service's)
    await adaSocket.call.gameService.watchWorld(WORLD);
    // a page load or a reconnect: the membership is there, nothing is written
    await adaSocket.call.gameService.watchWorld(WORLD);
    await adaSocket.call.gameService.joinGame(WORLD);
    // a chat created and an invite anywhere in the app
    const chat = await as(ada.id).chatService.createChat({ title: "Unrelated" });
    await as(ada.id).chatService.inviteUser({ id: chat.id, userId: bo.id, level: "Read" });
    // a death that sets no new best
    await testPrisma.gameScore.create({
      data: { worldId: GLOBAL_WORLD_ID, userId: ada.id, bestLength: 40 },
    });
    await persistScore(testDb, { id: ada.id, len: 12 });
    await settle();
    expect(app.frames({ event: "qd:changed", socketId: watcher.socket.id })).toHaveLength(0);

    // a new best is stored, and changes the topic once
    await persistScore(testDb, { id: ada.id, len: 55 });
    await app.frames.waitFor({ event: "qd:changed", socketId: watcher.socket.id });
    await settle();
    expect(app.frames({ event: "qd:changed", socketId: watcher.socket.id })).toHaveLength(1);
    const stored = await testPrisma.gameScore.findUniqueOrThrow({
      where: { worldId_userId: { worldId: GLOBAL_WORLD_ID, userId: ada.id } },
    });
    expect(stored.bestLength).toBe(55);
  });

  it("stores a first death's length, and leaves a better best as it is", async () => {
    await persistScore(testDb, { id: users.regular.id, len: 20 });
    await persistScore(testDb, { id: users.regular.id, len: 8 });
    expect(await as(users.regular.id).gameService.getMyBest(WORLD)).toEqual({ bestLength: 20 });
  });

  it("a repeat watch or join sends the world chat to no member's list (MYCHATS-ON-REPEAT-WATCHWORLD)", async () => {
    const ada = await createTestUser({ name: "Ada" });
    const bo = await createTestUser({ name: "Bo" });
    const adaSocket = await connect(ada.id);
    const boSocket = await connect(bo.id);
    const { chatId } = await adaSocket.call.gameService.watchWorld(WORLD);
    await boSocket.call.gameService.watchWorld(WORLD);
    // Bo's sidebar: their chat list, the world chat in it
    expect(await subscribeScope(boSocket, "chatService", "myChats", bo.id)).toMatchObject({
      ok: true,
    });
    await settle();
    app.frames.clear();

    for (let i = 0; i < 3; i++) await adaSocket.call.gameService.watchWorld(WORLD);
    await adaSocket.call.gameService.joinGame(WORLD);
    await settle();
    expect(app.frames({ event: "qd:c", socketId: boSocket.socket.id })).toHaveLength(0);

    // ...while a message in the world chat moves it in Bo's list, once
    await as(ada.id).messageService.postMessage({ chatId: must(chatId), content: "hi" });
    await app.frames.waitFor({ event: "qd:c", socketId: boSocket.socket.id });
    await settle();
    expect(app.frames({ event: "qd:c", socketId: boSocket.socket.id })).toHaveLength(1);
  });

  it("joins the world chat once when two sockets of a user watch at the same time", async () => {
    const ada = await createTestUser({ name: "Ada" });
    const [page, tab] = await Promise.all([connect(ada.id), connect(ada.id)]);
    const [first, second] = await Promise.all([
      page.call.gameService.watchWorld(WORLD),
      tab.call.gameService.watchWorld(WORLD),
    ]);
    expect(second.chatId).toBe(first.chatId);
    expect(
      await testPrisma.chatMember.count({
        where: { chatId: must(first.chatId), userId: ada.id },
      }),
    ).toBe(1);
  });
});

describe("GameService on the realtime kit", () => {
  it("channel input moves the snake; the snapshot echoes the ack seq", async () => {
    const { socket, bootstrap } = await joined(users.regular.id);
    const me = must(bootstrap.snaps.find((s) => s.id === users.regular.id));
    // the seed is the current world: every snake, at once
    await subscribeWorld(socket);

    sendInput(socket, { frames: [frame(7)] });
    await settled(socket);
    const snapshot = await tickTo(socket);

    const mine = must(snapshot.players.find((p) => p.id === users.regular.id));
    expect(mine.ack).toBe(7);
    expect(Math.hypot(mine.x - me.x, mine.y - me.y)).toBeGreaterThan(0);
    expect(typeof snapshot.t).toBe("number");
    // a later subscriber's seed is the world as of that tick
    const late = await connect(users.moderator.id);
    expect((await subscribeWorld(late)).map((seeded) => seeded.tick)).toEqual([snapshot.tick]);
  });

  it("steps each frame of a message once, in order: four frames advance the ack by 4 over two ticks", async () => {
    const { socket } = await joined(users.regular.id);
    await subscribeWorld(socket);
    const frames = [1, 2, 3, 4].map((seq) => frame(seq));

    sendInput(socket, { frames });
    // the next message repeats the frames not yet acknowledged
    sendInput(socket, { frames: frames.slice(1) });
    await settled(socket);

    const mine = async () =>
      must((await tickTo(socket)).players.find((p) => p.id === users.regular.id));
    // a backlog: three in the first tick, the last in its own
    expect((await mine()).ack).toBe(3);
    const second = await mine();
    expect(second.ack).toBe(4);
    // nothing queued: the snake coasts on its last intent, standing in for frame 5
    const third = await mine();
    expect(third.ack).toBe(5);
    expect([third.x, third.y]).not.toEqual([second.x, second.y]);
  });

  it("packs each snapshot: the stream's table names a player who joins after the seed", async () => {
    const { socket } = await joined(users.regular.id);
    await subscribeWorld(socket);
    await tickTo(socket);

    // the next snapshot introduces the moderator, whom the seed did not name
    await as(users.moderator.id).gameService.joinGame(WORLD);
    const snapshot = await tickTo(socket);
    expect(snapshot.players.map((p) => p.id).sort()).toEqual(
      [users.regular.id, users.moderator.id].sort(),
    );
    expect(decoderOf(socket).unnamed).toBe(0);
    // what it decodes to is a world snapshot
    expect(worldSnapshotSchema.safeParse(snapshot).success).toBe(true);
    // once the window's snapshots introduced both, one is a fraction of its JSON
    for (let i = 0; i < GAME_FOOD_WINDOW; i++) await tickTo(socket);
    const steady = await tickToItem(socket);
    const decoded = decoderOf(socket).decode(steady.b);
    expect(decoded.players).toHaveLength(2);
    expect(JSON.stringify(steady).length).toBeLessThan(JSON.stringify(decoded).length / 2);
  });

  it("seeds a subscriber with the current world, food included, computed from the running sim", async () => {
    await as(users.regular.id).gameService.joinGame(WORLD);
    const runtime = gameRuntime(testDb);
    for (let i = 0; i < 3; i++) runtime.loop.tickOnce();

    const [seed, ...rest] = await subscribeWorld(await connect(null));
    expect(rest).toEqual([]);
    const world = runtime.sim.getBootstrapState();
    expect(must(seed).tick).toBe(runtime.sim.tick);
    expect(must(seed).players.map((p) => p.id)).toEqual(world.snaps.map((s) => s.id));
    // every piece of food in one entry at its own tick, which replaces a
    // client's food; the ticks that follow change it
    expect(must(seed).food?.map((entry) => entry.tick)).toEqual([runtime.sim.tick]);
    expect(
      must(seed)
        .food?.[0]?.spawned?.map((f) => f.id)
        .sort(),
    ).toEqual(world.food.map((f) => f.id).sort());
  });

  describe("food on the volatile world stream", () => {
    let restore: () => void = () => undefined;

    beforeEach(async () => {
      // Food spawns every third tick for these tests, so changes land on
      // dropped and kept snapshots both
      const { sim } = gameRuntime(testDb);
      const { foodSpawnIntervalTicks, maxFood } = sim.tunables;
      sim.applyTunables({ foodSpawnIntervalTicks: 3, maxFood: 10_000 });
      restore = () => {
        sim.applyTunables({ foodSpawnIntervalTicks, maxFood });
      };
      // a player keeps the world ticking
      await as(users.regular.id).gameService.joinGame(WORLD);
    });

    afterEach(() => {
      restore();
    });

    function serverFood(): string[] {
      return gameRuntime(testDb)
        .sim.getBootstrapState()
        .food.map((f) => f.id)
        .sort();
    }

    it("repeats each tick's food change: a client that drops every other snapshot ends with the server's food", async () => {
      const socket = await connect(null);
      const food = new FoodTracker();
      for (const seed of await subscribeWorld(socket)) food.keyframe(seed);

      let missed = 0;
      for (let i = 0; i < 40; i++) {
        const snapshot = await tickTo(socket);
        if (i % 2 === 0) {
          // dropped: a change of its own tick reaches the client with the next
          if (snapshot.food?.some((entry) => entry.tick === snapshot.tick) === true) missed++;
          continue;
        }
        expect(food.apply(snapshot)).toBe(false);
      }

      expect(missed).toBeGreaterThan(0);
      expect(food.tick).toBe(gameRuntime(testDb).sim.tick);
      expect(food.ids()).toEqual(serverFood());
      expect(food.resyncs).toBe(0);
    });

    it("a client that misses more snapshots than the window subscribes again, and converges on the keyframe", async () => {
      const socket = await connect(null);
      const food = new FoodTracker();
      for (const seed of await subscribeWorld(socket)) food.keyframe(seed);

      // more snapshots lost than the window holds: food spawned meanwhile that none holds now
      for (let i = 0; i < GAME_FOOD_WINDOW + 4; i++) await tickTo(socket);
      expect(food.apply(await tickTo(socket))).toBe(true);
      expect(food.awaitingKeyframe).toBe(true);
      // the stream again: its seed is the world now
      for (const seed of await subscribeWorld(socket)) food.keyframe(seed);
      expect(food.awaitingKeyframe).toBe(false);
      expect(food.apply(await tickTo(socket))).toBe(false);

      expect(food.ids()).toEqual(serverFood());
      expect(food.resyncs).toBe(1);
    });
  });

  it("a second joiner arrives at the first player as a playerJoined event", async () => {
    const { socket: first } = await joined(users.regular.id);
    const { bootstrap } = await joined(users.moderator.id);

    const meta = await worldEvent(
      first,
      "playerJoined",
      (payload) => payload.id === users.moderator.id,
    );
    expect(typeof meta.hue).toBe("number");
    expect(bootstrap.players.map((p) => p.id)).toEqual(
      expect.arrayContaining([users.regular.id, users.moderator.id]),
    );
  });

  it("drops channel input from a socket that has not joined the world's room", async () => {
    const { socket: inside } = await joined(users.regular.id);
    await subscribeWorld(inside);
    // The same user's second socket never called watchWorld or joinGame: the
    // requirement is the sending socket's own, so its input is dropped
    const outside = await connect(users.regular.id);
    sendInput(outside, { frames: [frame(5)] });
    await settled(outside);
    let mine = must((await tickTo(inside)).players.find((p) => p.id === users.regular.id));
    expect(mine.ack).toBe(0);

    sendInput(inside, { frames: [frame(6)] });
    await settled(inside);
    mine = must((await tickTo(inside)).players.find((p) => p.id === users.regular.id));
    expect(mine.ack).toBe(6);
  });

  it("drops malformed channel payloads silently", async () => {
    const { socket } = await joined(users.regular.id);
    await subscribeWorld(socket);

    sendInput(socket, { frames: [{ seq: "nope", dx: "x" }] });
    sendInput(socket, null);
    sendInput(socket, "garbage");
    sendInput(socket, { frames: [{ seq: -1, dx: 1, dy: 0, boost: false }] });
    // a bare frame (no `frames`), none, and more than a message holds
    sendInput(socket, frame(1));
    sendInput(socket, { frames: [] });
    const tooMany = Array.from({ length: GAME_INPUT_FRAMES_MAX + 1 }, (_, i) => frame(i + 1));
    sendInput(socket, { frames: tooMany });
    await settled(socket);

    const mine = must((await tickTo(socket)).players.find((p) => p.id === users.regular.id));
    expect(mine.ack).toBe(0);
    expect(socket.socket.connected).toBe(true);
  });

  it("token-buckets channel floods without disconnecting the socket", async () => {
    const { socket } = await joined(users.regular.id);
    await subscribeWorld(socket);

    for (let seq = 1; seq <= 500; seq++) {
      sendInput(socket, { frames: [frame(seq)] });
    }
    await settled(socket);

    const mine = must((await tickTo(socket)).players.find((p) => p.id === users.regular.id));
    // the burst (3 seconds' worth) went through, the rest was dropped; the
    // snake's queue keeps the newest frames it holds and steps them
    expect(mine.ack).toBeGreaterThan(0);
    expect(mine.ack).toBeLessThan(500);
    expect(socket.socket.connected).toBe(true);
  });

  it("leaveGame broadcasts playerLeft", async () => {
    const { socket: stays } = await joined(users.regular.id);
    const { socket: leaves } = await joined(users.moderator.id);

    expect(await leaves.call.gameService.leaveGame(WORLD)).toEqual({ ok: true });

    await worldEvent(stays, "playerLeft", (left) => left.id === users.moderator.id);
    expect(gameRuntime(testDb).sim.hasPlayer(users.moderator.id)).toBe(false);
    // the socket stays in the world's room, spectating
    await worldEvent(leaves, "playerLeft", (left) => left.id === users.moderator.id);
  });

  it("a disconnect takes the player out of the sim", async () => {
    const { socket: watcher } = await joined(users.regular.id);
    const { socket } = await joined(users.moderator.id);
    expect(gameRuntime(testDb).sim.hasPlayer(users.moderator.id)).toBe(true);

    socket.close();

    // the game service's own onRoomLeave: the test app was given none
    await worldEvent(watcher, "playerLeft", (left) => left.id === users.moderator.id);
    expect(gameRuntime(testDb).sim.hasPlayer(users.moderator.id)).toBe(false);
    expect(gameRuntime(testDb).sim.hasPlayer(users.regular.id)).toBe(true);
  });

  it("any socket of the user in the world's room anchors the player (dual-socket presence)", async () => {
    // A second tab spectates on its own socket; the page joins on another
    const tab = await connect(users.regular.id);
    await tab.call.gameService.watchWorld(WORLD);
    const { socket: page } = await joined(users.regular.id);

    // The page reloads: the other socket keeps the player in the world
    page.close();
    await vi.waitFor(() => {
      expect(app.server.rooms.size(GLOBAL_WORLD_ROOM)).toBe(1);
    });
    await settled(tab);
    expect(gameRuntime(testDb).sim.hasPlayer(users.regular.id)).toBe(true);

    // The last socket gone: the player leaves the sim
    tab.close();
    await vi.waitFor(() => {
      expect(gameRuntime(testDb).sim.hasPlayer(users.regular.id)).toBe(false);
    });
  });

  it("an anonymous spectator joins the world's room and receives snapshots", async () => {
    const runtime = gameRuntime(testDb);
    expect(runtime.loop.tickOnce()).toBeNull();

    const spectator = await connect(null);
    const world = await spectator.call.gameService.watchWorld(WORLD);
    expect(world.chatId).toBeTruthy();
    expect(runtime.sim.playerCount()).toBe(0);
    await subscribeWorld(spectator);

    // A lone anonymous spectator is an audience: the world keeps ticking, and
    // its snapshots reach them
    const snapshot = await tickTo(spectator);
    expect(snapshot.tick).toBeGreaterThan(0);
    // ...but an anonymous socket never steers anything: channels need a principal
    sendInput(spectator, { seq: 1, dx: 1, dy: 0, boost: false });
    await settled(spectator);
    expect(spectator.socket.connected).toBe(true);

    // The spectator leaves: nobody watches, the world freezes again
    spectator.close();
    await vi.waitFor(() => {
      expect(app.server.rooms.size(GLOBAL_WORLD_ROOM)).toBe(0);
    });
    expect(runtime.loop.tickOnce()).toBeNull();
  });

  it("service administrators list game worlds through the admin kit; others are refused", async () => {
    const gameAdmin = await createTestUser({ serviceAccess: { gameService: "Admin" } });

    const list = await as(gameAdmin.id).gameService.adminList({});
    expect(list.items.map((world) => world.id)).toContain(GLOBAL_WORLD_ID);
    const renamed = await as(gameAdmin.id).gameService.adminUpdate({
      id: GLOBAL_WORLD_ID,
      data: { name: "Snake — Renamed" },
    });
    expect(renamed.name).toBe("Snake — Renamed");

    await expect(as(users.regular.id).gameService.adminList({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    // a chat Admin holds no grant on the game
    await expect(as(users.admin.id).gameService.adminList({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
