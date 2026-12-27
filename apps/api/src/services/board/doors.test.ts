// Who is at the door of a board, with a clock that the tests move.

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Doors } from "./doors.js";

const MINUTE = 60_000;
const [ben, cleo] = [
  { id: "ben", name: "Ben" },
  { id: "cleo", name: "Cleo" },
];
const rooms = { join: () => true };

let doors: Doors;
/** What was told last about each door. */
let told: Record<string, string[]>;
beforeEach(() => {
  vi.useFakeTimers();
  told = {};
  doors = new Doors({ knock: 5 * MINUTE, refused: 60 * MINUTE }, (id, people) => {
    told[id] = people.map(({ name }) => name);
  });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Lets so many minutes go by. The server looks once a minute for what is over. */
function wait(minutes: number): void {
  for (let minute = 0; minute < minutes; minute += 1) {
    vi.advanceTimersByTime(MINUTE);
    doors.sweep();
  }
  vi.advanceTimersByTime(1);
}

it("knows who is there, for five minutes after each knock", () => {
  doors.knock("shop", ben, rooms);
  // nobody hears of it before the call is answered
  expect(told).toEqual({});
  doors.knock("shop", cleo, rooms);
  wait(3);
  expect(told).toEqual({ shop: ["Ben", "Cleo"] });
  expect(doors.at("plants")).toEqual([]);
  doors.knock("shop", cleo, rooms);
  wait(3);
  expect(told).toEqual({ shop: ["Cleo"] });
  wait(3);
  expect(told).toEqual({ shop: [] });
});

it("forgets whoever has gone, or was let in", () => {
  doors.knock("shop", ben, rooms);
  doors.knock("shop", cleo, rooms);
  doors.knock("plants", cleo, rooms);
  // other rooms are none of its business
  for (const room of ["board:shop", "door:ben", "door::shop", "ben:shop"]) doors.leaveRoom(room);
  expect(doors.at("shop")).toEqual([ben, cleo]);
  doors.leaveRoom("door:cleo:shop");
  expect(doors.leave("shop", "ben")).toBe(true);
  expect(doors.leave("shop", "ben")).toBe(false);
  wait(1);
  expect(told).toEqual({ shop: [], plants: ["Cleo"] });
});

it("hears nobody for an hour at a door that turned them away, and tells nobody", () => {
  // nobody can be turned away before they knock
  doors.turnAway("shop", "ben");
  doors.knock("shop", ben, rooms);
  wait(1);
  expect(told).toEqual({ shop: ["Ben"] });
  doors.turnAway("shop", "ben");
  doors.knock("shop", ben, rooms);
  doors.knock("shop", cleo, rooms);
  doors.knock("plants", ben, rooms);
  wait(1);
  expect(told).toEqual({ shop: ["Cleo"], plants: ["Ben"] });
  wait(58);
  doors.knock("shop", ben, rooms);
  expect(doors.at("shop")).toEqual([]);
  wait(1);
  doors.knock("shop", ben, rooms);
  expect(doors.at("shop")).toEqual([ben]);
});

it("has room for twenty at one door", () => {
  const all = Array.from({ length: 21 }, (_, k) => ({ id: `u${String(k)}`, name: String(k) }));
  for (const who of all) doors.knock("shop", who, rooms);
  expect(doors.at("shop")).toEqual(all.slice(0, 20));
  // whoever is there can knock again
  wait(3);
  for (const who of all) doors.knock("shop", who, rooms);
  wait(3);
  expect(doors.at("shop")).toEqual(all.slice(0, 20));
  doors.leave("shop", "u7");
  doors.knock("shop", { id: "u20", name: "20" }, rooms);
  expect(doors.at("shop").at(-1)?.name).toBe("20");
});

it("lets somebody knock five times a minute, wherever that is", () => {
  const knocks = (who: string): boolean => {
    try {
      doors.count(who);
      return true;
    } catch (error) {
      expect(error).toMatchObject({ code: "RATE_LIMITED" });
      return false;
    }
  };
  vi.advanceTimersByTime(MINUTE / 2);
  const tries = Array.from({ length: 6 }, () => knocks("ben"));
  expect(tries).toEqual([true, true, true, true, true, false]);
  expect(knocks("cleo")).toBe(true);
  vi.advanceTimersByTime(MINUTE / 2);
  doors.sweep();
  expect(knocks("ben")).toBe(false);
  vi.advanceTimersByTime(MINUTE / 2);
  expect(knocks("ben")).toBe(true);
});

it("takes a knock only from somebody whose going it hears of", () => {
  expect(() => {
    doors.knock("shop", ben, { join: () => false });
  }).toThrow(QuickdrawError);
  expect(doors.at("shop")).toEqual([]);
});
