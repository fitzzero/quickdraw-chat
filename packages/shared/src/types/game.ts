// ============================================================================
// Game Service — types shared by the API, the web app, the bench's bots
// and (as the documented wire contract) a client of another language. The
// contract is
// contracts/game.ts; on quickdraw protocol v5 (docs/protocol-v5.md in
// @fitzzero/quickdraw-core) the game's traffic is:
//
//   commands       qd:call  gameService.joinGame | watchWorld | respawn | ...
//                  (watchWorld and joinGame put the CALLING socket in the
//                  world's room, GLOBAL_WORLD_ROOM)
//   client → server qd:ch   ["gameService", "input", GameInputs]
//                  (at most one a tick, 40Hz, fire-and-forget; dropped
//                  unless the sending socket is in the world's room)
//   server → client qd:stream ["gameService", "world", worldId,
//                  PackedWorldItem]
//                  (40Hz, volatile; each item a packed WorldSnapshot, see
//                  game/snapshotCodec.ts; the subscribe answers the current
//                  world)
//   server → room  qd:event ["gameService", "playerJoined" | "playerLeft" |
//                  "death" | "leaderboard", payload] (reliable)
//
// A party (host mode) is a world one player's browser hosts; see the party
// section at the end of this file.
// ============================================================================

/**
 * The single global world. A deterministic id (not a cuid) so the API, seed,
 * tests, and the clients can all reference it without a lookup, and so
 * the row can be recreated idempotently (e.g. after test-database resets).
 */
export const GLOBAL_WORLD_ID = "gameworld_global";
export const GLOBAL_WORLD_SLUG = "global";

/**
 * The global world's app room. watchWorld and joinGame put the calling socket
 * in it: its sockets hear the world's events, a player stays in the sim while
 * any socket of theirs is in it, and the input channel accepts only sockets
 * in it.
 */
export const GLOBAL_WORLD_ROOM = "world:gameworld_global";

/** Server simulation tick rate (Hz). Clients run prediction at the same rate. */
export const GAME_TICK_RATE = 40;

/** Frames one input message carries: its newest and the three before it. */
export const GAME_INPUT_FRAMES = 4;

/** Frames one carries at most: every step of a display frame that hung, up to a quarter second. */
export const GAME_INPUT_FRAMES_MAX = Math.round(0.25 * GAME_TICK_RATE);

/**
 * One input frame from a client. `seq` increments per frame, and the client
 * steps its prediction once per frame; the server steps the snake one frame
 * a tick, in seq order, and echoes the last seq its state holds in
 * PlayerSnap.ack, so the client drops acknowledged frames and replays the
 * rest (reconciliation). The server coasts a snake through a client's
 * stall, and the ack runs on, standing in for the frames to come: a client
 * whose newest frame falls behind the ack numbers its next frame after it
 * (the server refuses the seqs it stood in for, and stepping them would
 * count their movement twice).
 */
export interface GameInput {
  seq: number;
  /** Desired direction (normalized client-side; server re-normalizes). */
  dx: number;
  dy: number;
  boost: boolean;
}

/**
 * One message on the input channel: the newest frame last, with up to
 * GAME_INPUT_FRAMES - 1 unacknowledged ones before it, so the frames of a
 * lost or late message arrive with the next one; after a display frame that
 * hung, every step of it. The server queues each frame once by seq and steps
 * one a tick, up to three while a backlog drains; a tick with none queued
 * coasts on the last intent, and `PlayerSnap.ack` covers the coast as the
 * next frame, which then steers the next tick instead of stepping: the ack
 * always counts the steps.
 */
export interface GameInputs {
  frames: GameInput[];
}

/** Per-player state in a snapshot. Bodies are derived from head paths client-side. */
export interface PlayerSnap {
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /**
   * Length in segments, with its fraction (a float32 in the packed
   * snapshot): the client's prediction decides boost from it as the server
   * does.
   */
  len: number;
  boost: boolean;
  /**
   * Seq of the last input frame the server's state holds for this player,
   * stepped or coasted for (reconciliation anchor). It runs ahead of a
   * client that stalled.
   */
  ack: number;
  /**
   * The server adopted the intent of a frame of this player's that arrived
   * after a coast stood in for it (a frame that landed just after the tick),
   * or the next frame to arrive was past such a frame (the client numbered
   * past it at a round trip under a tick, or the messages carrying it were
   * lost), since the last tick's snapshot. A client that hears it on a fifth of
   * its snapshots moves its frame clock half a tick earlier, off the tick
   * boundary (at most once per half second). Absent when not.
   */
  late?: boolean;
}

export interface FoodDTO {
  id: string;
  x: number;
  y: number;
  /** Segments gained when eaten. */
  v: number;
}

/** Ticks of food changes every snapshot repeats (300 ms), so a dropped one costs nothing. */
export const GAME_FOOD_WINDOW = Math.round(0.3 * GAME_TICK_RATE);

/** The food one tick changed. */
export interface FoodDelta {
  tick: number;
  spawned?: FoodDTO[];
  eaten?: string[];
}

/**
 * Pushed to the world stream every tick (volatile). Players are full; food
 * is delta-encoded, and each snapshot repeats the changes of the
 * GAME_FOOD_WINDOW ticks up to its own (`food`, the ticks that changed food,
 * oldest first), so a client that missed a snapshot applies them with the
 * next. A client applies each tick's change once, in tick order. One that
 * missed more than the window subscribes to the stream again: its seed is a
 * keyframe of the current world (every snake, and all the food in one entry
 * at its own tick, with no `t`), which replaces the food the client holds.
 * A client takes a keyframe's food and its player names, never its snakes:
 * it may be handled after newer snapshots.
 * The watchWorld/joinGame bootstrap holds the same world too.
 */
export interface WorldSnapshot {
  tick: number;
  /**
   * Server send time (epoch ms, stamped by the loop at emit — the sim stays
   * pure). Lets clients estimate clock offset + one-way delay instead of
   * inferring the timeline from arrival cadence. Optional/additive so older
   * clients ignore it.
   */
  t?: number;
  players: PlayerSnap[];
  food?: FoodDelta[];
}

/**
 * The world stream's item: a WorldSnapshot packed into bytes, base64
 * (`b`). Decode it with a SnapshotDecoder (game/snapshotDecoder.ts), one
 * per client, kept across
 * its subscriptions and reset for another server's world: the players are
 * named by the stream's id table, which each snapshot and keyframe
 * introduces.
 */
export interface PackedWorldItem {
  b: string;
}

export interface GamePlayerMeta {
  id: string;
  name: string | null;
  /** 0-360, assigned at join; drives snake color on every client. */
  hue: number;
}

export interface GameDeathEvent {
  id: string;
  /** Final length, for kill-feed style UI. */
  len: number;
  /** The snake it ran into, with its name (an NPC's too). */
  by?: { id: string; name: string | null };
  /**
   * What of `by` its head met in its front arc: `by`'s head (a head-on, or
   * the back of `by`'s head), or its body.
   */
  contact?: "head" | "body";
}

export interface LeaderboardEntry {
  id: string;
  name: string | null;
  len: number;
}

/**
 * Spectate bootstrap: full world state without spawning. The page's game
 * client boots into this (watchWorld); joinGame (called by the pre-game
 * dialog) is what actually spawns the player.
 */
export interface WorldBootstrap {
  worldId: string;
  /** The world's global chat (null until bootstrapped). */
  chatId: string | null;
  tick: number;
  tickRate: number;
  bounds: { w: number; h: number };
  players: GamePlayerMeta[];
  snaps: PlayerSnap[];
  food: FoodDTO[];
}

export interface GameBootstrap extends WorldBootstrap {
  you: GamePlayerMeta;
}

/** NPC ids are namespaced; clients use this for 🤖 markers etc. */
export const NPC_ID_PREFIX = "npc-";

export interface HighScoreEntry {
  userId: string;
  name: string | null;
  image: string | null;
  isGuest: boolean;
  bestLength: number;
}

// ============================================================================
// Party worlds (host mode). One player's browser hosts the party: its page
// runs the sim (PartyWorld, game/party.ts) and serves the party's
// host-served members over peer links. The server keeps the row, the code,
// the room, the chat and who hosts, and reads none of the party's traffic
// (over its relay it only passes it on).
//
//   commands        qd:call gameService.hostParty | joinParty | playParty |
//                   leaveParty | closeParty (hostParty, joinParty and
//                   playParty put the CALLING socket in partyRoom(worldId))
//   player → host   partyInput: GameInputs (host-served channel, the
//                   link's fast)
//   host → player   partyWorld: WorldSnapshot, raw (host-served stream,
//                   volatile; its seed is a keyframe)
//                   partyEvents: PartyEvent (host-served stream, reliable,
//                   the link's rel; its seed names every player)
//   server → room   qd:event partyPlayer | partyPlayerLeft | hostLeft |
//                   partyClosed (reliable)
// ============================================================================

/** The prefix of every party's app room: the party input channel requires one. */
export const PARTY_ROOM_PREFIX = "party:";

/** A party's app room: the sockets of its players, and its host's. */
export function partyRoom(worldId: string): string {
  return `${PARTY_ROOM_PREFIX}${worldId}`;
}

/** The party a room is, or null for any other room. */
export function partyOfRoom(room: string): string | null {
  return room.startsWith(PARTY_ROOM_PREFIX) ? room.slice(PARTY_ROOM_PREFIX.length) : null;
}

/** How many characters of PARTY_CODE_ALPHABET a party code is (K7QD). */
export const PARTY_CODE_LENGTH = 4;

/** The characters of a party code: letters and digits, without 0, O, 1, I and L. */
export const PARTY_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** The `kind` of a world a player's browser hosts (GameWorld.kind); a server's world is "server". */
export const PARTY_WORLD_KIND = "party";

/** The most users a party holds: each a page and a game, so two links to its host. */
export const PARTY_MAX_USERS = 16;

/** What hostParty answers: the party's world, its code and its chat. */
export interface PartyHosted {
  worldId: string;
  code: string;
  chatId: string | null;
}

/**
 * What joinParty answers: a WorldBootstrap without the world (`tick` 0, no
 * players, snakes or food: the host's streams carry them), plus the party's
 * code and its host. `hostSocketId` is null while the party has no host.
 */
export interface PartyBootstrap extends WorldBootstrap {
  code: string;
  hostUserId: string | null;
  hostSocketId: string | null;
}

/** A party's leaderboard, from its host: each player's round trip to it, and the fair link's lag. */
export interface PartyLeaderboard {
  kind: "leaderboard";
  entries: LeaderboardEntry[];
  /** Each linked player's round trip to the host (ms), by user id, as the host's links measure it. */
  rttMs: Record<string, number>;
  /** The lag the fair link gives the host's own user (ms), or null when it is off. */
  fairLinkMs: number | null;
}

/**
 * One item of a party's events stream: what the world's events are to the
 * server's world. Reliable, in order; the seed has a `joined` for every
 * player in the party and the latest leaderboard.
 */
export type PartyEvent =
  | ({ kind: "joined" } & GamePlayerMeta)
  | { kind: "left"; id: string }
  | ({ kind: "death" } & GameDeathEvent)
  | PartyLeaderboard;

/** The server's word to a party's room that a user asked to play: the host spawns (or respawns) them. */
export interface PartyPlayer {
  worldId: string;
  id: string;
  name: string | null;
}
