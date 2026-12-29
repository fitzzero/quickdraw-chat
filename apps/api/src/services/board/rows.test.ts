// How a board lies, for an agent that has missed something.

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room } from "@fitzzero/quickdraw-ui/board";
import { expect, it } from "vitest";
import { liesFor } from "./rows.js";

const BEN = { id: "ben", name: "Ben" };

it.each<[what: string, renames: (readonly [box: string, name: string])[], home: string]>([
  ["nothing", [], "Home"],
  ["a new name", [["Home", "Start"]], "Home"],
  [
    "a new name, and one more",
    [
      ["Home", "Start"],
      ["Start", "Shop"],
    ],
    "Home",
  ],
  [
    "a new name, and another page with the old one",
    [
      ["Home", "Start"],
      ["Cart", "Home"],
    ],
    "Start",
  ],
])("knows a page by the name that the agent has seen, after %s", (_what, renames, home) => {
  const text = "Home: screen, 390 x 844\n\nCart: screen, 390 x 844\n  Pay: same as Home.Menu\n";
  const places = { Home: [0, 0], Cart: [480, 0] } as const;
  const said = { id: "n", says: "Is that all?", by: "Ben" };
  const start = {
    n: 1,
    text: text.replace("844", "844\n  Menu: 900 high"),
    beside: { places, notes: [{ ...said, on: "Home.Menu" }] },
  };
  const room = new Room(start, Date.now);
  const seen = room.tree;
  const from = room.n;
  for (const [k, [box, name]] of renames.entries()) {
    const changes: Change[] = [{ do: "rename", box, name }];
    expect(room.take({ id: String(k), page: "ben", at: room.n, changes }, BEN).wrong).toEqual([]);
  }
  const { tree, places: at, notes, sizeOf } = liesFor(room, seen, room.since(from));
  expect(tree.boxes[0]?.name).toBe(home);
  expect(at.get(home)).toEqual([0, 0]);
  expect(notes).toEqual([{ ...said, on: `${home}.Menu` }]);
  // and the other one still finds the part there that it repeats
  const [one = 0, other] = tree.boxes.map(({ name }) => sizeOf(name, tree).high);
  expect(one).toBeGreaterThan(900);
  expect(other).toBe(one);
});
