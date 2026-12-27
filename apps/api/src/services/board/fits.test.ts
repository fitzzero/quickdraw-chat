// What an agent hears about a page that it can't see.

import { readText, type Tree } from "@fitzzero/quickdraw-ui/bones";
import { expect, it } from "vitest";
import { misfits, sizeOf } from "./fits.js";

const EMPTY: Tree = { boxes: [], arrows: [] };

/** A page on a phone with these boxes, as a text. */
function drawn(boxes: string): Tree {
  const { tree, wrong } = readText(`Home: screen, 390 x 844\n${boxes}`);
  expect(wrong).toEqual([]);
  return tree;
}

it.each([
  [
    "a box in a low row",
    `  Plant: row, 84 high
    About: rest
      Name: title "Monstera"
      Due: text "Every 7 days"
      Next: text "Due today"`,
    ["Next sticks out of About by 9 below: Plant is only 84 high"],
  ],
  [
    "a row that is too full, once",
    `  Bar: row
    One: 100 wide
    Two: 100 wide
    Three: 100 wide
    Four: 100 wide
    Five: 100 wide`,
    ["Five sticks out of Bar by 186 to the right: Home is only 390 wide"],
  ],
  [
    "a button that is narrower than its words",
    '  Save: button "Save all of the changes", 60 wide',
    ["the words in Save are 130 too wide: Save is only 60 wide"],
  ],
  [
    "a word that breaks, but no text that has more lines",
    `  Row: row
    Side: 300 wide
    Title: title "Notifications", rest
  Text: text "This is a text with more words than there's room for on a single line of a phone"`,
    ["the words in Title are 53 too wide: Home is only 390 wide"],
  ],
  [
    "a text in a box that is too low",
    '  Hint: text "This is a text with more words than there\'s room for on one line", 20 high',
    ["the words in Hint are 24 too high: Hint is only 20 high"],
  ],
  [
    "nothing about what scrolls",
    `  List: scrolls, 100 high
    One: 80 high
    Two: 80 high
  Tabs: row, scrolls
    One: 300 wide
    Two: 300 wide`,
    [],
  ],
  [
    "nothing about what lies on top, or in another state",
    `  List: 60 high
    Empty: text "Nothing here yet, and that is all there is to say about it", 20 high, only in empty
    Row: 40 high
  Menu: over Home, 300 x 200, right
    Item: 40 high`,
    [],
  ],
  [
    "nothing about Japanese, which breaks anywhere",
    '  Text: text "雨がやんだら猫が戻る雨がやんだら猫が戻る", 100 wide',
    [],
  ],
  ["nothing about accents, which take no room", '  Save: button "éééééééééé", 110 wide', []],
])("tells %s", (_what, boxes, says) => {
  expect(misfits(EMPTY, drawn(boxes))).toEqual(says);
});

it("looks only at the pages that have changed, and tells what is new first", () => {
  const words = (count: number): string =>
    Array.from(
      { length: count },
      (_, k) => `  Button ${String(k)}: button "Far too long", 40 wide`,
    ).join("\n");
  const before = drawn(words(8));
  const after = drawn(`${words(8)}\n  New: button "Far too long", 40 wide`);
  expect(misfits(before, after)).toEqual([
    "the words in New are 71 too wide: New is only 40 wide",
    ...["Button 0", "Button 1", "Button 2", "Button 3", "Button 4"].map(
      (name) => `the words in ${name} are 71 too wide: ${name} is only 40 wide`,
    ),
  ]);
  expect(misfits(after, after)).toEqual([]);
});

it("says nothing about a page that can't be laid out, and doesn't fail", () => {
  const home: Tree["boxes"][number] = {
    name: "Home",
    get inside(): never {
      throw new Error("A mistake in the layout");
    },
  };
  const tree = { boxes: [home], arrows: [] };
  expect(misfits(EMPTY, tree)).toEqual([]);
  expect(sizeOf("Home", tree)).toEqual({ wide: 390, high: 844 });
});
