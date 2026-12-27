// What the threads need from quickdraw-ui's `Room.follow`: a pin stands at its box, whatever becomes of
// that. Real strokes in a real room, and undo as a page does it.

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room } from "@fitzzero/quickdraw-ui/board";
import { describe, expect, it } from "vitest";
import { type Spot, whereIs } from "./pins.js";

const BEN = { id: "ben", name: "Ben" };
const TEXT = "Hoard: screen\n  Head: row\n    Dragon: picture\n  Book\n\nMagic: screen\n  Head\n";

/** A room with a pin at the dragon, that somebody draws in. */
function hoard(on = "Hoard.Head.Dragon") {
  const room = new Room({ n: 1, text: TEXT, beside: {} });
  let pin: Spot = { on };
  let k = 0;
  const draws = (changes: readonly Change[], undoes?: string): string => {
    const { n } = room;
    k += 1;
    const id = `s${String(k)}`;
    const back = undoes !== undefined && { undoes };
    const sent = { id, page: "ben", at: n, changes, ...back };
    expect(room.take(sent, BEN).wrong).toEqual([]);
    pin = room.follow(pin, n);
    return sent.id;
  };
  return {
    draws,
    /** Takes back the last stroke that still stands. */
    undoes: (): string => {
      const plan = room.undo("ben");
      return draws(plan?.changes ?? [], plan?.undoes);
    },
    /** Where the pin stands, or nothing when its box is gone. */
    at: () => whereIs(pin),
  };
}

const remove = (box: string): Change => ({ do: "remove", box });
const rename = (box: string, name: string): Change => ({ do: "rename", box, name });
const add = (into: string, name: string): Change => ({ do: "add", into, box: { name } });

describe("a pin", () => {
  it("stays where it is while others draw", () => {
    const { draws, at } = hoard();
    draws([
      add("Hoard.Head", "Gold"),
      { do: "set", box: "Hoard.Head.Dragon", facts: { wide: 90 } },
    ]);
    expect(at()).toBe("Hoard.Head.Dragon");
  });

  it("follows its box, and every box around it, to another name and another page", () => {
    const { draws, undoes, at } = hoard();
    draws([rename("Hoard", "Lair")]);
    expect(at()).toBe("Lair.Head.Dragon");
    draws([rename("Lair.Head.Dragon", "Egg"), { do: "move", box: "Lair.Head.Egg", into: "Magic" }]);
    expect(at()).toBe("Magic.Egg");
    undoes();
    expect(at()).toBe("Lair.Head.Dragon");
  });

  it("goes with its box, and another one with the same name doesn't get it", () => {
    const { draws, at } = hoard();
    draws([remove("Hoard.Head.Dragon")]);
    expect(at()).toBeUndefined();
    draws([add("Hoard.Head", "Dragon")]);
    expect(at()).toBeUndefined();
    // not in one stroke either
    const other = hoard();
    other.draws([remove("Hoard.Head.Dragon"), add("Hoard.Head", "Dragon")]);
    expect(other.at()).toBeUndefined();
  });

  it.each([
    ["the box itself", [remove("Hoard.Head.Dragon")]],
    ["the one around it", [remove("Hoard.Head")]],
    ["the whole page", [remove("Hoard")]],
  ] satisfies [string, Change[]][])(
    "is back when somebody takes back that they've deleted %s",
    (_what, changes) => {
      const { draws, undoes, at } = hoard();
      draws(changes);
      expect(at()).toBeUndefined();
      undoes();
      expect(at()).toBe("Hoard.Head.Dragon");
    },
  );

  // `Room.follow` only follows the box that was deleted, and not the one in it that undo moves home.
  // Once quickdraw-ui does that, this test says so, and is no known fault any more
  it.fails("is back when its box was moved into the one that was deleted in the same stroke", () => {
    const { draws, undoes, at } = hoard();
    draws([{ do: "move", box: "Hoard.Head.Dragon", into: "Magic.Head" }, remove("Magic.Head")]);
    undoes();
    expect(at()).toBe("Hoard.Head.Dragon");
  });

  it("is back under the name that the page around it has by now", () => {
    const { draws, undoes, at } = hoard();
    const stroke = draws([remove("Hoard.Head")]);
    draws([rename("Hoard", "Lair")]);
    expect(at()).toBeUndefined();
    // what somebody else has done meanwhile stays, so only the deletion is taken back
    draws(
      [{ do: "add", into: "Lair", box: { name: "Head", inside: [{ name: "Dragon" }] } }],
      stroke,
    );
    expect(at()).toBe("Lair.Head.Dragon");
    undoes();
    expect(at()).toBe("Hoard.Head.Dragon");
  });
});
