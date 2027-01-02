// What an agent hears about a page that it can't see.

import { readText, type Tree } from "@fitzzero/quickdraw-ui/bones";
import { describe, expect, it } from "vitest";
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
    "a closed choice that is narrower than its words, which end before its triangle",
    '  Size: choice "Choose a size", 100 wide',
    ["the words in Size are 43 too wide: Size is only 100 wide"],
  ],
  ["nothing about a closed choice that has room for both", '  Size: choice "Size", 76 wide', []],
  [
    "a tick that is narrower than its words",
    '  Read: tick "I have read all of it", 100 wide',
    ["the words in Read are 49 too wide: Read is only 100 wide"],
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
    Two: 300 wide
  Cards: row, wraps, scrolls, 200 high
    One: 300 wide, 150 high
    Two: 300 wide, 150 high`,
    [],
  ],
  [
    "what is too much for a row that goes on in the next line",
    `  Cards: row, wraps, 200 high
    One: 300 wide, 150 high
    Two: 300 wide, 150 high`,
    ["Two sticks out of Cards by 116 below: Cards is only 200 high"],
  ],
  [
    "nothing about what lies on top",
    `  Row: 40 high
  Menu: over Home, 60 x 20, right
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

describe("a box that can look another way", () => {
  it.each([
    [
      "what doesn't fit in another state, with its name",
      `  List: 200 high
    Row: 60 high, only in filled
    Hint: button "Plant the first one", 60 wide, only in empty
    Note: 300 high, only in no connection`,
      [
        'when List is "empty", the words in Hint are 91 too wide: Hint is only 60 wide',
        'when List is "no connection", Note sticks out of List by 114 below: List is only 200 high',
      ],
    ],
    [
      "once what doesn't fit in any of them",
      `  Save: button "Save all of the changes", 60 wide
  List
    Row: 60 high, only in filled
    Hint: text "Nothing here yet", only in empty`,
      ["the words in Save are 130 too wide: Save is only 60 wide"],
    ],
    [
      "that something sticks out even farther in another state, but not that it does so less",
      `  List: 100 high
    Row: 120 high, only in filled
    Hint: 150 high, only in empty
    Wait: 110 high, only in loading`,
      [
        "Row sticks out of List by 34 below: List is only 100 high",
        'when List is "empty", Hint sticks out of List by 64 below: List is only 100 high',
      ],
    ],
    [
      "what needs two states at once, once",
      `  List: 100 high
    Row: 60 high, only in filled
    Slow: 150 high, only in loading, only in slow`,
      ['when List is "loading", Slow sticks out of List by 64 below: List is only 100 high'],
    ],
    [
      "what is in a state of a box that is only there in another one",
      `  List: 200 high
    Row: 60 high, only in filled
    Hint: 100 high, only in empty
      Short: 20 high, only in closed
      Long: 120 high, only in open`,
      [
        'when List is "empty" and Hint is "open", Long sticks out of Hint by 34 below: Hint is only 100 high',
      ],
    ],
    [
      "what is wrong with a field, as a state of that field",
      `  Form: 60 high
    Email: field, takes email
    Mistake: text "That's no address", 40 high, for Email, only in wrong`,
      ['when Email is "wrong", Mistake sticks out of Form by 48 below: Form is only 60 high'],
    ],
    [
      "what is wrong with a field that repeats a part",
      `  Form: 60 high
    Email: same as Address
    Mistake: text "That's no address", 40 high, for Email, only in wrong
Address: field, takes email`,
      ['when Email is "wrong", Mistake sticks out of Form by 48 below: Form is only 60 high'],
    ],
    [
      "what is wrong with a field that is only there in another state",
      `  Main: 120 high
    List: 60 high, only in filled
    Email: field, only in new
    Mistake: text "That's no address", 90 high, for Email, only in wrong, only in new`,
      [
        'when Main is "new" and Email is "wrong", Mistake sticks out of Main by 38 below: Main is only 120 high',
      ],
    ],
    [
      "what is wrong with a field, in a state of the form that its text needs as well",
      `  Form: 60 high
    Email: field
    Mistake: text "That's no address", 40 high, for Email, only in wrong, only in open`,
      [
        'when Form is "open" and Email is "wrong", Mistake sticks out of Form by 48 below: Form is only 60 high',
      ],
    ],
    [
      "each text about one field, in the state of the form that it needs",
      `  Form: 100 high
    Email: field
    Mistake: text "That's no address", for Email, only in wrong
    Taken: text "That one is taken", 60 high, for Email, only in wrong, only in new
    Unknown: text "Nobody has that one", 90 high, for Email, only in wrong, only in known`,
      [
        'when Form is "new" and Email is "wrong", Taken sticks out of Form by 60 below: Form is only 100 high',
        'when Form is "known" and Email is "wrong", Unknown sticks out of Form by 90 below: Form is only 100 high',
      ],
    ],
    [
      "a second text about a field, in a box that is only there in another state",
      `  Form
    Email: field
    Mistake: text "That's no address", for Email, only in wrong
    Summary: 30 high, only in failed
      Again: text "Your address", 40 high, for Email, only in wrong`,
      [
        'when Form is "failed" and Email is "wrong", Again sticks out of Summary by 24 below: Summary is only 30 high',
      ],
    ],
    [
      "what is wrong with a field while two states of its form hold at once",
      `  Form: 60 high
    Email: field
    Mistake: text "That's no address", 40 high, for Email, only in wrong, only in loading, only in slow`,
      [
        'when Form is "loading" and Email is "wrong", Mistake sticks out of Form by 48 below: Form is only 60 high',
      ],
    ],
    [
      "what is wrong with a field, without a state that its form shows by itself",
      `  Form: 60 high
    Email: field
    Mistake: text "That's no address", 40 high, for Email, only in wrong, only in filled`,
      ['when Email is "wrong", Mistake sticks out of Form by 48 below: Form is only 60 high'],
    ],
    [
      "what is wrong with a field on top of the page, whatever state its form is in",
      `  Form
    Email: field
    Mistake: text "That's no address", 40 wide, over Home, for Email, only in wrong, only in open`,
      ['when Email is "wrong", the words in Mistake are 41 too wide: Mistake is only 40 wide'],
    ],
    [
      "what is wrong with the form itself",
      `  Form: 60 high
    Email: field
    Trouble: text "That didn't work", 40 high, only in wrong`,
      ['when Form is "wrong", Trouble sticks out of Form by 48 below: Form is only 60 high'],
    ],
  ])("tells %s", (_what, boxes, says) => {
    expect(misfits(EMPTY, drawn(boxes))).toEqual(says);
  });

  it("is looked at on every page that shows it, by the address where it's drawn", () => {
    const list = `  List: 200 high
    Row: 60 high, only in filled
    Hint: 190 high, only in empty`;
    const { tree, wrong } = readText(
      `Home: screen, 390 x 844\n${list}\nSide: screen, 390 x 844\n  Again: same as Home.List, 100 high`,
    );
    expect(wrong).toEqual([]);
    expect(misfits(EMPTY, tree)).toEqual([
      'when List is "empty", Hint sticks out of List by 4 below: List is only 200 high',
      'when List is "empty", Again.Hint sticks out of Again by 104 below: Again is only 100 high',
    ]);
  });

  it("doesn't cost more than so many looks, however many states somebody draws", () => {
    const lastOf = (count: number): string[] => {
      const states = Array.from({ length: count }, (_, k) => {
        const high = k === count - 1 ? 150 : 50;
        return `    Box ${String(k)}: ${String(high)} high, only in state ${String(k)}`;
      });
      return misfits(EMPTY, drawn(`  List: 100 high\n${states.join("\n")}`));
    };
    expect(lastOf(20)).toEqual([
      'when List is "state 19", Box 19 sticks out of List by 64 below: List is only 100 high',
    ]);
    expect(lastOf(40)).toEqual([]);
  });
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
