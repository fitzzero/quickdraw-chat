/**
 * A whole session of the game client in two pages (tests/game.spec.ts).
 *
 * Two pages of /game?probe=1 on the worker's server, each playing as a guest
 * through the real dialog and steered to the world's centre by the page's
 * probe (apps/web/src/game/probe.ts, which records what the client sees):
 *
 *   1. both play as their own users: the guest route, a hello naming the
 *      guest, the world's bootstrap, their own snake in the next snapshot;
 *   2. each sees the other's snake move: drawn where the world stream's
 *      snapshots, interpolated on the world clock, put it;
 *   3. a death reaches both (the snakes meet in the centre), and the dead
 *      player respawns (Respawn in the dialog);
 *   4. the leaderboard reaches both, naming both players;
 *   5. each holds the server's food: each tick's change applied once, from
 *      the window every snapshot repeats;
 *   6. ada's client hears no snapshot for a second (the probe's blackout,
 *      more than the window): it asks for a keyframe and holds the server's
 *      food again, and bo, who missed nothing, asked for none;
 *   7. the API restarts on the same port: both pages reconnect by
 *      themselves, rejoin the new world, and see each other move again,
 *      their world clocks on the new world's ticks (which start over);
 *   8. each holds the new world's food, none of the old world's left.
 *
 * Then a party (party.ts): a Node client hosts one, both pages join it by its
 * code through the dialog over the relay to the host, see each other move,
 * hear a death on partyEvents, and see the host end it. The session fails
 * when a page logged an error.
 */

import type { ServerTrace } from "@project/bench";
import type { BrowserServer } from "@fitzzero/quickdraw-core/testing/browser";
import type { Browser } from "playwright/test";
import {
  createGroundTruthRecorder,
  type GroundTruthRecorder,
} from "../../api/src/bench/ground-truth.js";
import type { GameRuntime } from "../../api/src/services/game/runtime.js";
import { WebClient, sawMove, step, type Probe } from "./client.js";
import { checkParty } from "./party.js";
import { startWorld } from "./world.js";

/** Two players and no NPCs in a small world: the snakes meet within seconds. */
const WORLD = {
  simSeed: 11,
  tunables: { npcCount: 0, worldWidth: 900, worldHeight: 900 },
};
const CENTRE = { x: 450, y: 450 };
/** A second without snapshots: longer than the food window, so the client must ask for a keyframe. */
const BLACKOUT_MS = 1_000;

/**
 * True when `client`'s world clock renders just behind the newest snapshot
 * (the interpolation delay and the trip), not on another world's timeline:
 * after a restart the new world's ticks start over. The pages run the
 * default `RemotesMode` (playback); at the present the render tick is the
 * estimate, at or past the newest tick, and this check would say no.
 */
function clockOnTime(client: WebClient, from: number): boolean {
  const seen = client.since(from, "seen").at(-1);
  if (typeof seen?.tick !== "number" || typeof seen.renderTick !== "number") return false;
  const behind = seen.tick - seen.renderTick;
  return behind > 0 && behind < 10;
}

/** True for a probe's list of ids (a food probe's, a leaderboard's). */
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** A food probe's ids, sorted, as one string. */
function idsOf(probe: Probe): string {
  const { ids } = probe;
  if (!isStringArray(ids)) throw new TypeError(`a ${probe.kind} probe without its ids`);
  return [...ids].sort().join(",");
}

/** True when a food probe holds the food the server held at the probe's tick. */
function foodMatches(probe: Probe, { recorder }: Running): boolean {
  const { food }: ServerTrace = recorder.trace();
  const truth = food?.find((entry) => entry.tick === probe.tick);
  return truth !== undefined && idsOf(probe) === truth.ids.join(",");
}

/**
 * True when `client`'s latest food since probe `from` is the food the server
 * held at the same tick, and not its first since then: the client applied
 * the world's food changes, each tick's once, and kept no stale food.
 */
function heldServerFood(client: WebClient, running: Running, from: number): boolean {
  const probes = client.since(from, "food");
  const first = probes[0];
  const last = probes.at(-1);
  if (first === undefined || last === undefined) return false;
  return foodMatches(last, running) && idsOf(last) !== idsOf(first);
}

/** What a page recorded last, for a failed step: its counts, and its newest entries of the kinds that explain most. */
function dump(client: WebClient): void {
  const kinds = ["connected", "disconnected", "world", "joined", "blackout", "death", "food"];
  const counts = kinds.map((kind) => `${kind} ${String(client.since(0, kind).length)}`).join(", ");
  console.error(
    `  ${client.name}: ${String(client.probes.length)} probes (${counts}); user ${client.userId}`,
  );
  for (const probe of client.probes.filter((p) => p.kind !== "seen").slice(-8)) {
    const { ids, ...rest } = probe;
    const food = Array.isArray(ids) ? ` ids×${String(ids.length)}` : "";
    console.error(`    ${JSON.stringify(rest)}${food}`);
  }
  for (const error of client.errors) console.error(`    page error: ${error}`);
}

/** The two pages, and each with the other. */
interface Players {
  readonly ada: WebClient;
  readonly bo: WebClient;
  readonly both: readonly WebClient[];
  readonly pairs: readonly (readonly [WebClient, WebClient])[];
}

/** The world that the server runs, and what it really held. */
interface World {
  game: GameRuntime;
  recorder: GroundTruthRecorder;
}

/** What the session needs of the worker's server. */
type Server = Pick<BrowserServer, "port" | "start" | "stop">;

/** The server the pages talk to, and its world: the restart check begins both anew. */
interface Running extends World {
  readonly server: Server;
}

/** Starts the server with the session's world. */
async function startServer(server: Server): Promise<World> {
  const recorder = createGroundTruthRecorder();
  await server.start();
  // At once, so no page is there before this world is, and the recorder sees its first tick
  const game = startWorld({ ...WORLD, onTick: recorder.onTick });
  recorder.seedFood(game.sim.keyframe());
  return { game, recorder };
}

const ownSnake = (probe: Probe): boolean => probe.kind === "seen" && probe.me !== null;

async function checkJoinAndMove({ both, pairs }: Players): Promise<void> {
  await step(
    "both play as their own users (the guest route, a hello, the world, their own snake)",
    async () => {
      for (const client of both) {
        await client.steer(CENTRE.x, CENTRE.y);
        const hello = await client.playAsGuest();
        // the client starts over as the guest: its world, then its snake
        await client.waitFor("the guest's world", hello, (p) => p.kind === "world");
        await client.waitFor("its own snake", hello, ownSnake);
      }
    },
  );
  await step("each sees the other's snake move", async () => {
    for (const [client, other] of pairs) {
      await client.waitFor(`${other.name} moving`, 0, () => sawMove(client, other, 0));
      await client.waitFor("its world clock on time", 0, () => clockOnTime(client, 0));
    }
  });
}

async function checkDeathAndLeaderboard({ ada, bo, both }: Players): Promise<void> {
  await step("a death reaches both pages, and the dead player respawns", async () => {
    const death = await ada.waitFor("a death", 0, (p) => p.kind === "death");
    await bo.waitFor("the same death", 0, (p) => p.kind === "death" && p.id === death.id);
    const dead = both.find((client) => client.userId === death.id);
    if (dead === undefined) throw new Error(`a death of ${String(death.id)}, neither player`);
    // the dead page's own probe of that death (both hear every death, in
    // order): its respawned snake comes after it
    const after = dead.probes.findIndex((p) => p.kind === "death" && p.id === death.id);
    await dead.waitFor("its respawned snake", after, ownSnake);
  });
  await step("the leaderboard reaches both, naming both players", async () => {
    for (const client of both) {
      await client.waitFor(
        "a leaderboard",
        0,
        ({ kind, ids }) =>
          kind === "leaderboard" &&
          isStringArray(ids) &&
          ids.includes(ada.userId) &&
          ids.includes(bo.userId),
      );
    }
  });
}

/** Each page's food against the server's, from probe `fromOf(client)` on. */
async function checkFood(
  label: string,
  { both }: Players,
  running: Running,
  fromOf: (client: WebClient) => number,
): Promise<void> {
  await step(label, async () => {
    for (const client of both) {
      const from = fromOf(client);
      await client.waitFor("a match with the server's food", from, () =>
        heldServerFood(client, running, from),
      );
    }
  });
}

/**
 * ada's client hears no snapshot for a second (more than the food window):
 * past its blackout, it asked for a keyframe, and its food is the server's
 * at a tick after the blackout.
 */
async function checkFoodResync({ ada }: Players, running: Running): Promise<void> {
  await step(
    "a page that missed a second of snapshots asks for a keyframe, then holds the server's food",
    async () => {
      const mark = ada.probes.length;
      await ada.blackout(BLACKOUT_MS);
      const end = await ada.waitFor(
        "the end of its blackout",
        mark,
        (p) => p.kind === "blackout" && p.phase === "end",
      );
      const from = ada.probes.indexOf(end);
      const after = Number(end.tick);
      await ada.waitFor("a match with the server's food after a keyframe", from, () => {
        const last = ada.since(from, "food").at(-1);
        return (
          last !== undefined &&
          Number(last.resyncs) >= 1 &&
          Number(last.tick) > after &&
          foodMatches(last, running)
        );
      });
    },
  );
}

/** bo's client heard every snapshot: it asked for no keyframe. */
async function checkNoResync({ bo }: Players): Promise<void> {
  await step("a page that missed no snapshot asks for no keyframe", () => {
    const last = bo.since(0, "food").at(-1);
    if (last === undefined) throw new Error("bo recorded no food probe");
    if (Number(last.resyncs) !== 0) {
      throw new Error(`bo asked for ${String(last.resyncs)} keyframes, and missed nothing`);
    }
  });
}

/** Resolves once `test` holds, or rejects after `timeoutMs`. */
async function until(what: string, test: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!test()) {
    if (Date.now() > deadline) throw new Error(`no ${what} within ${String(timeoutMs / 1000)} s`);
    await new Promise<void>((resolveWait) => {
      setTimeout(resolveWait, 100);
    });
  }
}

/** Stops the server and starts a new one on its port. */
async function checkRestart({ both, pairs }: Players, running: Running): Promise<void> {
  await step("the API restarts: both reconnect, rejoin and see each other move", async () => {
    const marks = new Map(both.map((client) => [client, client.probes.length]));
    const mark = (client: WebClient): number => marks.get(client) ?? 0;
    await running.server.stop();
    for (const client of both) {
      await client.waitFor("the disconnect", mark(client), (p) => p.kind === "disconnected");
    }
    Object.assign(running, await startServer(running.server));
    for (const client of both) {
      await client.waitFor("a new hello", mark(client), (p) => p.kind === "connected");
      await client.waitFor("a new bootstrap", mark(client), (p) => p.kind === "world");
      // the page's joinGame runs again on the new connection
      await until(
        `${client.name} in the restarted world`,
        () => running.game.sim.hasPlayer(client.userId),
        10_000,
      );
    }
    for (const [client, other] of pairs) {
      const from = mark(client);
      await client.waitFor(`${other.name} moving again`, from, () => sawMove(client, other, from));
      // within seconds: a clock left on the old world's timeline catches up
      // only when the new world's ticks pass it, many seconds later
      await client.waitFor(
        "its clock on the new world's time",
        from,
        () => clockOnTime(client, from),
        10_000,
      );
    }
  });
}

/** The checks, in order, on two pages that opened the game. */
async function checkSession(players: Players, running: Running, hostUserId: string): Promise<void> {
  await checkJoinAndMove(players);
  await checkDeathAndLeaderboard(players);
  await checkFood(
    "each holds the server's food, each tick's change applied once",
    players,
    running,
    () => 0,
  );
  await checkFoodResync(players, running);
  await checkNoResync(players);
  await checkRestart(players, running);
  // the new world's ids repeat the old one's: its keyframe and its
  // bootstrap must replace them
  await checkFood(
    "each holds the new world's food, none of the old world's",
    players,
    running,
    (client) => client.probes.map((probe) => probe.kind).lastIndexOf("world"),
  );
  await checkParty(
    `http://localhost:${String(running.server.port)}`,
    { both: players.both, pairs: players.pairs },
    hostUserId,
  );
  for (const client of players.both) {
    if (client.errors.length > 0) {
      throw new Error(`${client.name}'s page logged errors:\n  ${client.errors.join("\n  ")}`);
    }
  }
}

/** Two pages of the game through a whole session, then a party. */
export async function playSession(options: {
  readonly server: Server;
  readonly browser: Browser;
  readonly webUrl: string;
  /** Who hosts the party, from Node. */
  readonly hostUserId: string;
}): Promise<void> {
  const { server, browser, webUrl, hostUserId } = options;
  const ada = new WebClient("ada", browser, webUrl);
  const bo = new WebClient("bo", browser, webUrl);
  const players: Players = {
    ada,
    bo,
    both: [ada, bo],
    pairs: [
      [ada, bo],
      [bo, ada],
    ],
  };
  await server.stop();
  const running: Running = { server, ...(await startServer(server)) };
  try {
    for (const client of players.both) await client.open();
    await checkSession(players, running, hostUserId);
  } catch (error) {
    for (const client of players.both) dump(client);
    throw error;
  } finally {
    for (const client of players.both) await client.stop();
    // the next test's server runs a quiet world again
    await server.stop();
  }
}
