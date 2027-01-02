// What an agent hears that draws what a list can look like, and forgets its rows.

import { change, readText, type Tree } from "@fitzzero/quickdraw-ui/bones";
import { bones } from "@fitzzero/quickdraw-ui/skin";
import { layPage, newRuler, numberOf } from "@fitzzero/quickdraw-ui/unstable";
import { expect, it } from "vitest";
import { rowsLeftIn } from "./states.js";

const { tree: list } = readText(`Plants: screen, 390 x 844
  List
    Head: title "Your plants"
    Plant: row, many
  Add: button "Add a plant"
`);
const HINT = 'add List.Hint: text "Nothing here yet", only in empty';

/** The same drawing after an agent's lines. */
function after(before: Tree, ...lines: readonly string[]): Tree {
  const { tree, wrong } = change(before, lines.join("\n"));
  expect(wrong).toEqual([]);
  return tree;
}

it("tells which rows are still there in the first states of a list, and how to change that", () => {
  const both = after(list, HINT, 'add List.Wait: text "Loading", only in loading');
  expect(rowsLeftIn(list, both)).toEqual([
    `Plant is still there when List is "empty" or "loading". If it shouldn't be: set Plant: only in filled`,
  ]);
  // the line does it
  expect(rowsLeftIn(list, after(both, "set Plant: only in filled"))).toEqual([]);
});

/** Whether one sees this box on the page of the plants, before anybody has chosen a state. */
function isSeen(tree: Tree, path: string): boolean {
  const ruler = newRuler((text) => text.length * 8);
  const { page, part } = layPage(tree, "Plants", { skin: bones, ruler });
  return part.isThere[numberOf(page, path)] ?? false;
}

it.each([
  ["with a title above the rows", list, HINT],
  ["without anything else in it", after(list, "remove List.Head"), HINT],
  ["with the hint above the rows", list, `${HINT}, before Plant`],
])("still shows the rows at first once somebody has written that line, %s", (_, before, hint) => {
  const drawn = after(before, hint);
  const [says = ""] = rowsLeftIn(before, drawn);
  const right = after(drawn, says.slice(says.indexOf("set ")));
  expect(isSeen(right, "Plants.List.Plant")).toBe(true);
  expect(isSeen(right, "Plants.List.Hint")).toBe(false);
});

it("says it once, and not with each state that comes later", () => {
  const hint = after(list, HINT);
  expect(rowsLeftIn(hint, after(hint, "add List.Wait: only in loading"))).toEqual([]);
});

const { tree: form } = readText(`Trip: screen, 390 x 844
  Form
    Email: field, takes email
    Guest: row, many
`);
const MISTAKE = `add Form.Mistake: text "That's no address", for Email, only in wrong`;
const NOBODY = 'add Form.Hint: text "Nobody yet", only in empty';
const TROUBLE = `add Form.Trouble: text "That didn't work", only in wrong`;

it.each([
  ["nothing about what is wrong with a field", form, [MISTAKE], []],
  ["only the state of the form, with both in one stroke", form, [MISTAKE, NOBODY], ["empty"]],
  ["the first state of a form that has a mistake", after(form, MISTAKE), [NOBODY], ["empty"]],
  ["the state that a mistake needs as well", form, [`${MISTAKE}, only in open`], ["open"]],
  ["what is wrong with the form itself", form, [TROUBLE], ["wrong"]],
])("tells %s", (_what, before, lines, states) => {
  expect(rowsLeftIn(before, after(before, ...lines))).toEqual(
    states.map(
      (is) =>
        `Guest is still there when Form is "${is}". If it shouldn't be: set Guest: only in filled`,
    ),
  );
});

it("says nothing about a box that always has the same around its states", () => {
  const menu = after(list, "add Plants.Menu", 'add Menu.Name: text "Sort"');
  const both = after(menu, "add Menu.Open: only in open", "add Menu.Closed: only in closed");
  expect(rowsLeftIn(menu, both)).toEqual([]);
});
