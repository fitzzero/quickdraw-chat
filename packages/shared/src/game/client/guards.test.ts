import { describe, expect, it } from "vitest";
import {
  isGameDeathEvent,
  isGamePlayerMeta,
  isPackedWorldItem,
  isPlayerLeft,
  isWorldSnapshot,
} from "./guards.js";

const UNTYPED = [null, undefined, "x", 3, true, []];

describe("the transports' checks of what they read", () => {
  it("take every world item and snapshot the server and a party's host send", () => {
    expect(isPackedWorldItem({ b: "AQID" })).toBe(true);
    expect(isWorldSnapshot({ tick: 7, players: [] })).toBe(true);
    expect(isWorldSnapshot({ tick: 7, t: 120, players: [], food: [] })).toBe(true);
  });

  it("take every event payload the server sends", () => {
    expect(isGamePlayerMeta({ id: "u1", name: "Ada", hue: 120 })).toBe(true);
    expect(isGamePlayerMeta({ id: "u1", name: null, hue: 0 })).toBe(true);
    expect(isPlayerLeft({ id: "u1" })).toBe(true);
    expect(isGameDeathEvent({ id: "u1", len: 12 })).toBe(true);
    expect(
      isGameDeathEvent({ id: "u1", len: 12, by: { id: "npc-1", name: null }, contact: "head" }),
    ).toBe(true);
    // a party host's death message carries its kind beside the event's fields
    expect(
      isGameDeathEvent({ kind: "death", id: "u1", len: 3, by: { id: "u2", name: "Bo" } }),
    ).toBe(true);
  });

  it("drop what is not an object", () => {
    for (const value of UNTYPED) {
      expect(isPackedWorldItem(value)).toBe(false);
      expect(isWorldSnapshot(value)).toBe(false);
      expect(isGamePlayerMeta(value)).toBe(false);
      expect(isPlayerLeft(value)).toBe(false);
      expect(isGameDeathEvent(value)).toBe(false);
    }
  });

  it("drop a payload missing a field, or with a field of another type", () => {
    expect(isPackedWorldItem({ b: 3 })).toBe(false);
    expect(isWorldSnapshot({ tick: "7", players: [] })).toBe(false);
    expect(isWorldSnapshot({ tick: 7 })).toBe(false);
    expect(isGamePlayerMeta({ id: "u1", name: "Ada" })).toBe(false);
    expect(isGamePlayerMeta({ id: "u1", hue: 3 })).toBe(false);
    expect(isPlayerLeft({})).toBe(false);
    expect(isGameDeathEvent({ id: "u1" })).toBe(false);
    expect(isGameDeathEvent({ id: "u1", len: 3, by: null })).toBe(false);
    expect(isGameDeathEvent({ id: "u1", len: 3, by: { id: 2, name: null } })).toBe(false);
    expect(isGameDeathEvent({ id: "u1", len: 3, contact: "tail" })).toBe(false);
  });
});
