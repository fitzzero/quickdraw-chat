/**
 * A board in words, for an agent: it reads and writes text, and quickdraw-ui
 * says what the text means. Here is only what an agent has to know besides the
 * drawing: who is there, the remarks, how the pages lie, and what the others have done.
 * What they say to it is in `told.ts`.
 */

import { entries, type Tree, type WrongLine, writeText } from "@fitzzero/quickdraw-ui/bones";
import {
  type ActiveNote,
  type BoardRow,
  type Hand,
  type Kept,
  type Note,
  type Room,
  sayRows,
  type Who,
} from "@fitzzero/quickdraw-ui/board";
import { isThere } from "./pins.js";
import { rowsOn } from "./rows.js";
import { addressIn, type Named, namesOf } from "./told.js";
import { quoted, unmarked, whose } from "./whose.js";

/** What an agent is told from. */
export interface Scene {
  readonly named: Named;
  readonly room: Room;
  /** The others who are there, and what their hands do. */
  readonly others: readonly (Hand & { readonly by: Who })[];
  /** What the others have done since it was told last, */
  readonly news: readonly Kept[];
  /** and whether that is so long ago that nobody can say it any more. */
  readonly isMissed: boolean;
}

/** So much of what somebody does in one go is told one by one. The drawing itself has the rest. */
const MOST_TOLD = 20;

/** Whether somebody can see a remark. On a box that is gone nobody can. */
const isSeen = (tree: Tree, { on }: ActiveNote): boolean => on === undefined || isThere(tree, on);

/** Some lines under a heading, or nothing when there are none. */
const part = (heading: string, lines: readonly string[]): string[] =>
  lines.length === 0 ? [] : [heading, ...lines.map((line) => `  ${line}`)];

/** Where a remark is. */
const at = (tree: Tree, on: string | undefined): string =>
  on === undefined ? "" : ` at ${addressIn(tree, on)}`;

/** The remarks that a stroke brings, changes or takes away. One that it only moves says nothing new. */
export function wordsIn({ stroke, besideBack }: Kept): readonly Note[] {
  const before = new Map(besideBack?.notes?.map(({ id, says }) => [id, says]));
  return (stroke.beside?.notes ?? []).filter(({ id, says }) => before.get(id) !== says);
}

/** What somebody did with remarks. */
function remarksIn(kept: Kept, { room }: Scene): string[] {
  const { by } = kept.stroke;
  const before = new Map(kept.besideBack?.notes?.map(({ id, says }) => [id, says ?? ""]));
  return wordsIn(kept).map(({ id, says, on, by: author, asks }) => {
    if (says === null) return `takes away a remark: ${quoted(before.get(id) ?? "")}`;
    // With undo, somebody can bring back what somebody else has said
    const back =
      author === undefined || author === by.name ? "" : `brings back that ${whose(author)} `;
    return `${back}${asks === true ? "asks" : "says"}${at(room.tree, on)}: ${quoted(says)}`;
  });
}

/** The first of many changes, and how many more there are. */
function mostOf(did: readonly string[]): string[] {
  const rest = did.length - MOST_TOLD;
  return [...did.slice(0, MOST_TOLD), ...(rest > 0 ? [`and ${String(rest)} more changes`] : [])];
}

/** What a stroke has drawn, each thing in a sentence. Many steps can be one, such as a page that is gone. */
export const drawnIn = ({ did, says }: Kept): readonly string[] =>
  (says ?? did.map((step) => step.says)).map(unmarked);

/** What somebody has done in one go, in a line. */
function told(kept: Kept, scene: Scene): string {
  const all = [...mostOf(drawnIn(kept)), ...remarksIn(kept, scene)];
  return scene.named(kept.stroke.by, `: ${all.join("; ")}`);
}

/** What the others have done since the agent was told last. */
function newsIn(scene: Scene): string[] {
  const { news, isMissed } = scene;
  if (isMissed) return ["too much has changed to say it one by one"];
  return news.map((kept) => told(kept, scene));
}

/** Who else is there, and what they have selected. */
function hereIn({ room: { tree }, others, named }: Scene): string[] {
  const names = namesOf(
    named,
    others.map(({ by }) => by),
  );
  return [
    names === "" ? "Nobody else is here." : `Here: ${names}`,
    // A hand can still be at a box that has just gone, or at one that nobody has
    ...others.flatMap(({ by, box }) =>
      box === undefined || !isThere(tree, box)
        ? []
        : [named(by, ` has selected ${addressIn(tree, box)}`)],
    ),
  ];
}

/** What stands beside the drawing: on the board itself, and at the boxes that are there. */
function remarksOn({ room }: Scene, rows: readonly BoardRow[]): string[] {
  const { tree, notes } = room;
  const headings = rows.map(({ says }) => says);
  return [...notes.values()]
    .filter((note) => isSeen(tree, note))
    .filter((note) => note.at === undefined || !headings.includes(note.says))
    .map(({ by = "Somebody", on, says, asks }) => {
      return `${whose(by)}${asks === true ? " asks" : ""}${at(tree, on)}: ${quoted(says)}`;
    });
}

/**
 * Some pages of a drawing as short text, with the arrows that begin or end there.
 * It's taken out of the whole text, so its addresses are right on the whole drawing.
 */
function textOf(tree: Tree, pages: ReadonlySet<string>): string {
  const isHere = (address: string): boolean => pages.has(address.split(".", 1)[0] ?? "");
  const spots = entries(tree);
  // First a line for each box, then one for each arrow
  const lines = writeText(tree)
    .split("\n")
    .filter((line) => line !== "")
    .map(unmarked);
  const boxes = spots.flatMap(({ path, box }, k) => {
    if (!isHere(path)) return [];
    return box.kind === "screen" ? ["", lines[k]] : [lines[k]];
  });
  const arrows = lines
    .slice(spots.length)
    .filter((_, k) => [tree.arrows[k]?.from, tree.arrows[k]?.to].some((end = "") => isHere(end)));
  return [...boxes, ...(arrows.length > 0 ? ["", ...arrows] : [])].join("\n").trim();
}

/** Everything an agent sees when it looks at a board, or at one page of it. */
export function lookAt(
  scene: Scene,
  title: string,
  { page, threads }: { readonly page?: string | undefined; readonly threads: readonly string[] },
): string {
  const { tree } = scene.room;
  const names = tree.boxes.map(({ name }) => name);
  if (page !== undefined && !names.includes(page)) {
    return `There's no page "${page}". The pages are: ${names.join(", ")}`;
  }
  const text = textOf(tree, new Set(page === undefined ? names : [page]));
  const rows = rowsOn(scene.room);
  const lines =
    page !== undefined || rows.length === 0 ? [] : sayRows(rows).split("\n").map(unmarked);
  // Nobody knows any more what has happened since, such as after a deploy. But all of it stands below
  const news = scene.isMissed && page === undefined ? [] : newsIn(scene);
  return [
    `The board ${quoted(title)}${page === undefined ? "" : `, only its page ${page}`}`,
    ...part("Threads:", page === undefined ? threads : []),
    ...hereIn(scene),
    ...part("Remarks:", remarksOn(scene, rows)),
    ...part("Since you looked last:", news),
    ...part("The pages lie in rows:", lines),
    "",
    text === "" ? "(It's empty.)" : text,
  ].join("\n");
}

/** What was wrong with which line of an agent's, or what there is to say about it, in their order. */
export function wrongIn(wrong: readonly WrongLine[]): string[] {
  return [...wrong]
    .sort((one, other) => one.line - other.line)
    .map(({ line, what }) => {
      // It's said by those who read the lines that draw, and they know nothing of a board
      const isUnknown = what.includes("A change starts with");
      const others = isUnknown ? ", and one for the board with line up, put or write" : "";
      return `line ${String(line)}: ${what}${others}`;
    });
}

/** What came of an agent's lines, and what it can't see in them by itself. */
interface Came {
  readonly did: readonly string[];
  /** What is done, although one sees nothing of it yet, such as a part in a state that nobody has drawn. */
  readonly unseen: readonly string[];
  readonly wrong: readonly string[];
  /** Rows that stay where a list is empty. */
  readonly left: readonly string[];
  readonly misfits: readonly string[];
}

/** The answer to an agent's lines. */
export function answerOf(scene: Scene, { did, unseen, wrong, left, misfits }: Came): string {
  return [
    ...(did.length === 0 ? ["Nothing was done."] : part("Done:", did)),
    ...part("Not to be seen yet:", unseen.map(unmarked)),
    ...part("Not done:", wrong.map(unmarked)),
    ...left.map(unmarked),
    ...part("Doesn't fit:", misfits.map(unmarked)),
    ...part("Since you looked last:", newsIn(scene)),
  ].join("\n");
}

/** What a stroke has done that takes another one back. Where things lie again is told when that's all of it. */
function backIn({ stroke, did, besideBack }: Kept, words: readonly Note[]): string[] {
  const before = new Map(besideBack?.notes?.map(({ id, says }) => [id, says ?? ""]));
  const all = [
    ...did.map(({ says }) => unmarked(says)),
    ...words.map(({ id, says }) =>
      says === null ? `${quoted(before.get(id) ?? "")} is gone` : `${quoted(says)} is back`,
    ),
  ];
  const isMoved = all.length === 0 && stroke.beside !== undefined;
  return isMoved ? ["what was moved lies where it did before"] : mostOf(all);
}

/** What came of taking back an agent's last stroke. */
export function takenBack(scene: Scene, mine: Kept | undefined, stays: readonly string[]): string {
  const did = mine === undefined ? [] : backIn(mine, wordsIn(mine));
  if (did.length === 0 && stays.length === 0) {
    const says = "Nothing was taken back: nothing of yours is left that can be.";
    return sayTo(scene, `${says} A box still goes with remove.`);
  }
  return [
    ...(did.length === 0 ? ["Nothing was taken back."] : part("Taken back:", did)),
    ...part("Not taken back, because of what others have done since:", stays.map(unmarked)),
    ...part("Since you looked last:", newsIn(scene)),
  ].join("\n");
}

/** Something short, and what the others have done since. */
export function sayTo(scene: Scene, says: string): string {
  return [says, ...part("Since you looked last:", newsIn(scene))].join("\n");
}

/** What an agent hears when it's its turn. */
export const YOUR_TURN = "It's your turn.";

/** It's the agent's turn: what the others have done, and the pages that have changed since, or that somebody means. */
export function turnOf(scene: Scene, before: Tree, boxes: readonly string[]): string {
  const { tree } = scene.room;
  const meant = new Set(boxes.map((box) => box.split(".", 1)[0]));
  const pages = tree.boxes
    .filter((box) => !before.boxes.includes(box) || meant.has(box.name))
    .map(({ name }) => name);
  return [
    YOUR_TURN,
    ...newsIn(scene),
    "",
    ...hereIn(scene),
    ...(pages.length === 0 ? [] : ["", "As it is now:", textOf(tree, new Set(pages))]),
  ].join("\n");
}

/** These are still at it, so there's more to come. */
export const stillAt = (named: Named, people: readonly Who[]): string =>
  `Still drawing: ${namesOf(named, people)}. Wait again to hear all of it.`;

/** The others see that an agent means this box. */
export const pointsAt = (scene: Scene, box: string): string =>
  sayTo(scene, `Everybody sees you at ${addressIn(scene.room.tree, box)}.`);

/** Nobody has done anything while the agent waited, for so many times by now. */
export function quietOf(scene: Scene, times: number, enough: number): string {
  const says =
    times < enough
      ? "Nobody has drawn yet. They may still be thinking, so wait again."
      : "Nobody has drawn for a while, so you can stop. Say that you'll go on when you're called.";
  return [sayTo(scene, says), ...hereIn(scene)].join("\n");
}
