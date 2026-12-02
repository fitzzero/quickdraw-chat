// The checks a transport runs on what it reads before it hands it to the
// client (GameWire): a protocol frame's stream item or event payload, and a
// party host's message, reach it untyped. Each reads the fields in place and
// allocates nothing, since the world's items arrive at the tick rate; an
// item that fails one is dropped, as a lost frame is. The shapes are the
// game contract's (contracts/game.ts).

import type {
  GameDeathEvent,
  GamePlayerMeta,
  PackedWorldItem,
  WorldSnapshot,
} from "../../types/game.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A player as the world names it: an id, and a name (null for none). */
function isNamed(value: unknown): value is { id: string; name: string | null } {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.name === null || typeof value.name === "string")
  );
}

/** The world stream's item, and its seed's: a snapshot packed into bytes, base64. */
export function isPackedWorldItem(item: unknown): item is PackedWorldItem {
  return isRecord(item) && typeof item.b === "string";
}

/** A snapshot as a party's host sends it, every player named inline: its tick and its players. */
export function isWorldSnapshot(data: unknown): data is WorldSnapshot {
  return isRecord(data) && typeof data.tick === "number" && Array.isArray(data.players);
}

/** `playerJoined`'s payload: the player's id, name (null for none) and hue. */
export function isGamePlayerMeta(payload: unknown): payload is GamePlayerMeta {
  return (
    isRecord(payload) &&
    typeof payload.id === "string" &&
    (payload.name === null || typeof payload.name === "string") &&
    typeof payload.hue === "number"
  );
}

/** `playerLeft`'s payload: the player's id. */
export function isPlayerLeft(payload: unknown): payload is { id: string } {
  return isRecord(payload) && typeof payload.id === "string";
}

/** `death`'s payload: the snake, its final length, and the snake it met and what of it. */
export function isGameDeathEvent(payload: unknown): payload is GameDeathEvent {
  return (
    isRecord(payload) &&
    typeof payload.id === "string" &&
    typeof payload.len === "number" &&
    (payload.by === undefined || isNamed(payload.by)) &&
    (payload.contact === undefined || payload.contact === "head" || payload.contact === "body")
  );
}
