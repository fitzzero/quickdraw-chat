// Two servers draw on the same board without knowing of each other, and then
// one of them does its strokes again on the other one's board.

import { change, type Change, entries, writeText } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Start } from "@fitzzero/quickdraw-ui/board";
import { fit } from "@fitzzero/quickdraw-ui/unstable";
import { describe, expect, it } from "vitest";
import { again } from "./again.js";

type Tree = Room["tree"];
const newRoom = (start?: Start): Room => new Room(start, Date.now);

const HOME: Change = { do: "add", box: { name: "Home", kind: "screen", wide: 390, high: 844 } };
const add = (name: string, high: number, into = "Home"): Change => ({
  do: "add",
  into,
  box: { name, high },
});
const rename = (box: string, name: string): Change => ({ do: "rename", box, name });
const move = (box: string, into: string): Change => ({ do: "move", box, into });

/** Takes a stroke, and gives back what was done. */
function draw(room: Room, page: string, ...changes: Change[]): readonly Change[] {
  const sent = { id: `${page} ${String(room.n)}`, page, at: room.n, changes };
  return room.take(sent, { id: page, name: page }).stroke?.changes ?? [];
}

/** Two servers that have read the same board. */
function twoServers(both: Room) {
  const row = { n: both.n, tree: both.tree };
  const [here, there] = [newRoom(both.start()), newRoom(both.start())];
  return { here, there, meet: () => again(here, row, structuredClone(there.start())) };
}

it.each<[what: string, there: Change[], here: Change[], after: string]>([
  [
    "both draw a box and name it",
    [add("Box", 5), rename("Home.Box", "Title")],
    [add("Box", 6), rename("Home.Box", "Foot"), add("Save", 7, "Home.Foot")],
    "Menu: 1 high\n  Card: 2 high\n  Foot: 6 high\n    Save: 7 high\n  Title: 5 high",
  ],
  [
    "both draw a box, and one draws into it",
    [add("Box", 5)],
    [add("Box", 6), add("Save", 7, "Home.Box")],
    "Menu: 1 high\n  Card: 2 high\n  Box 2: 6 high\n    Save: 7 high\n  Box: 5 high",
  ],
  [
    "it has another name there, and is drawn into here",
    [rename("Home.Menu", "List")],
    [add("Save", 7, "Home.Menu")],
    "List: 1 high\n    Save: 7 high\n  Card: 2 high",
  ],
  [
    "it has another name there, and is carried away and drawn into here",
    [rename("Home.Menu", "List")],
    [move("Home.Menu", "Home.Card"), add("Save", 7, "Home.Card.Menu")],
    "Card: 2 high\n    List: 1 high\n      Save: 7 high",
  ],
  [
    "it was carried away there, and has another name here",
    [move("Home.Menu", "Home.Card")],
    [rename("Home.Menu", "List"), add("Save", 7, "Home.List")],
    "Card: 2 high\n    List: 1 high\n      Save: 7 high",
  ],
  [
    "both draw a box into one that has another name there",
    [rename("Home.Menu", "List"), add("Box", 5, "Home.List")],
    [add("Box", 6, "Home.Menu"), add("Save", 7, "Home.Menu.Box")],
    "List: 1 high\n    Box: 5 high\n    Box 2: 6 high\n      Save: 7 high\n  Card: 2 high",
  ],
])("%s", (_what, theirs, ours, after) => {
  const both = newRoom();
  draw(both, "both", HOME, add("Menu", 1), add("Card", 2));
  const { here, there, meet } = twoServers(both);
  for (const one of theirs) draw(there, "there", one);
  for (const one of ours) draw(here, "here", one);
  const { room, lost } = meet();
  expect(lost).toEqual([]);
  expect(writeText(room.tree).trim()).toBe(`Home: screen, 390 x 844\n  ${after}`);
});

it("says what can't be done again", () => {
  const both = newRoom();
  draw(both, "both", HOME, add("Menu", 1));
  const { here, there, meet } = twoServers(both);
  draw(there, "there", { do: "remove", box: "Home.Menu" });
  draw(here, "here", add("Box", 6), add("Save", 7, "Home.Menu"));
  const { room, lost } = meet();
  expect(lost).toEqual([{ stroke: "here 1", why: ['no box is called "Home.Menu"'] }]);
  expect(entries(room.tree).map(({ path }) => path)).toEqual(["Home", "Home.Box"]);
});

describe("whatever both do", () => {
  /** The same numbers for the same seed. */
  function dice(seed: number) {
    let last = seed;
    const next = (): number => {
      last = (last * 48_271) % 2_147_483_647;
      return last / 2_147_483_647;
    };
    const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(next() * list.length)];
    return { next, pick };
  }
  const NAMES = ["Box", "Box", "Menu", "List", "Foot"];
  const pathsIn = (tree: Tree): string[] => entries(tree).map(({ path }) => path);

  /** Which box each one is in. Its height tells it from the others, whatever it's called. */
  const homes = (tree: Tree) =>
    new Map(entries(tree).map(({ box, parent }) => [box.high ?? 0, parent?.box.high ?? 0]));

  it.each([
    ["with few names", 0],
    ["with boxes that are carried around", 0.2],
  ])(
    "every box stays, %s",
    (_what, carries) => {
      for (let round = 1; round <= 300; round++) {
        const { next, pick } = dice(round * 7_919);
        let high = 0;
        const something = (tree: Tree): Change => {
          const [box, name] = [pick(pathsIn(tree)) ?? "Home", pick(NAMES) ?? "Box"];
          const what = next();
          high += 1;
          if (box === "Home" || what < 0.5) return add(name, high, box);
          return what < 1 - carries ? rename(box, name) : move(box, pick(pathsIn(tree)) ?? "Home");
        };
        /** One stroke by chance. Gives back the boxes that it has carried. */
        const drawSomething = (room: Room, page: string): number[] => {
          let { tree } = room;
          return draw(room, page, ...fit(tree, [something(tree)]).changes).flatMap((done) => {
            const was = entries(tree).find(
              (entry) => done.do === "move" && entry.path === done.box,
            );
            ({ tree } = change(tree, [done]));
            return was?.box.high ?? [];
          });
        };

        const both = newRoom();
        draw(both, "both", HOME);
        for (let k = 0; k < 4; k++) drawSomething(both, "both");
        const { here, there, meet } = twoServers(both);
        const carried = new Set<number>();
        for (let k = 0; k < 6; k++) {
          drawSomething(there, "there");
          for (const one of drawSomething(here, "here")) carried.add(one);
        }
        const { room, lost } = meet();

        // Each box is where the other server has it. This one's own boxes are where they are here,
        // and so is what was carried here, because that came later
        const [before, ours, theirs] = [homes(both.tree), homes(here.tree), homes(there.tree)];
        const wanted = new Map([...ours, ...theirs]);
        for (const one of carried) if (before.has(one)) wanted.set(one, ours.get(one) ?? 0);
        const together = homes(room.tree);
        expect(together.size).toBe(wanted.size);
        // Two boxes that were carried into each other can't both be there
        const isImpossible = lost.some(({ why }) => why.join().includes("into itself"));
        expect([round, isImpossible ? [] : lost]).toEqual([round, []]);
        if (!isImpossible) expect([round, together]).toEqual([round, wanted]);
      }
      // 300 rounds take three seconds, and longer on a machine that has other things to do
    },
    30_000,
  );
});
