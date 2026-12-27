/**
 * A board in words, for an agent: it reads and writes text, and quickdraw-ui
 * says what the text means. Here is only what an agent has to know besides the
 * drawing: who is there, the remarks, how the pages lie, and what the others have done.
 */

import { randomUUID } from "node:crypto";
import { entries, short, type Tree, writeText } from "@fitzzero/quickdraw-ui/bones";
import {
  type ActiveNote,
  type BoardRow,
  type Hand,
  type Kept,
  type Note,
  type Room,
  sayRows,
  type Who,
  type Wrong,
} from "@fitzzero/quickdraw-ui/board";
import { rowsOn } from "./rows.js";

/** What an agent is told from. */
export interface Scene {
  readonly room: Room;
  /** The agent's name among the pages. */
  readonly name: string;
  /** The others who are there, and what their hands do. */
  readonly others: readonly (Hand & { readonly by: Who })[];
  /** What the others have done since it was told last, */
  readonly news: readonly Kept[];
  /** and whether that is so long ago that nobody can say it any more. */
  readonly isMissed: boolean;
}

/** So much of what somebody does in one go is told one by one. The drawing itself has the rest. */
const MOST_TOLD = 20;

/** A question of this agent at a box. It's a remark, and its name says whose it is. */
export const newQuestion = (agent: string, on: string, says: string): Note => ({
  id: `asks ${randomUUID().slice(0, 8)} ${agent}`,
  on,
  says,
  asks: true,
});
/** Which agent has asked, when a remark holds a question. */
export const askedBy = ({ id, asks }: ActiveNote): string | undefined =>
  asks === true ? /^asks \w{8} (.+)$/u.exec(id)?.[1] : undefined;

/** Whether a drawing has a box at exactly this address. */
export const isThere = (tree: Tree, path: string): boolean =>
  entries(tree).some((entry) => entry.path === path);

/** Whether somebody can see a remark. On a box that is gone nobody can. */
const isSeen = (tree: Tree, { on }: ActiveNote): boolean => on === undefined || isThere(tree, on);

/** The question of an agent that nobody has answered yet, and still can. It has one at a time. */
export function openQuestion({ tree, notes }: Room, agent: string): ActiveNote | undefined {
  return [...notes.values()].find((note) => askedBy(note) === agent && isSeen(tree, note));
}

/** Some lines under a heading, or nothing when there are none. */
const part = (heading: string, lines: readonly string[]): string[] =>
  lines.length === 0 ? [] : [heading, ...lines.map((line) => `  ${line}`)];

/** Where a remark is. */
const at = (tree: Tree, on: string | undefined): string =>
  on === undefined ? "" : ` at ${short(tree, on)}`;

/** What somebody wrote, in quotes and on one line. So it never passes for a line of this text. */
const quoted = (words: string): string => JSON.stringify(words);

const hasWords = (note: Note): note is ActiveNote => note.says !== null;

/** Somebody has taken a question away. Whoever answers one says something instead, in the same stroke. */
function settled(
  question: ActiveNote,
  answer: ActiveNote | undefined,
  by: Who,
  { room, name }: Scene,
): string {
  const isMine = askedBy(question) === name;
  const whose = isMine ? "your question" : `the question of ${question.by ?? "somebody"}`;
  const what = `${whose}${at(room.tree, question.on)}, ${quoted(question.says)}`;
  if (answer === undefined) return `takes away ${what}, without an answer`;
  // An agent brings what its person has said in the chat
  const from = answer.by === undefined || answer.by === by.name ? "" : ` (${answer.by})`;
  return `answers ${what}: ${quoted(answer.says)}${from}`;
}

/** The remarks that a stroke brings, changes or takes away. One that it only moves says nothing new. */
export function wordsIn({ stroke, besideBack }: Kept): readonly Note[] {
  const before = new Map(besideBack?.notes?.map(({ id, says }) => [id, says]));
  return (stroke.beside?.notes ?? []).filter(({ id, says }) => before.get(id) !== says);
}

/** What somebody did with remarks. */
function remarksIn(kept: Kept, scene: Scene): string[] {
  const { tree } = scene.room;
  const { by, undoes } = kept.stroke;
  const notes = wordsIn(kept);
  const before = new Map(kept.besideBack?.notes?.filter(hasWords).map((note) => [note.id, note]));
  const said = notes.filter(hasWords);
  // An agent's next question takes the place of its last one, and doesn't answer it
  const isNext = by.isAgent === true && undoes === undefined && said.some((note) => note.asks);
  const lines: string[] = [];
  for (const { id, says, asks } of isNext ? [] : notes) {
    const old = before.get(id);
    if (old === undefined || asks === true) continue;
    if (old.asks === true) {
      // An answer stands where the question did. Whoever removes its box can write elsewhere as well
      const k = said.findIndex(({ on }) => on === old.on);
      lines.push(settled(old, k === -1 ? undefined : said.splice(k, 1)[0], by, scene));
    } else if (says === null) lines.push(`takes away a remark: ${quoted(old.says)}`);
  }
  const others = said.map((note) => {
    const does = note.asks === true ? "asks" : "says";
    // With undo, somebody can bring back what somebody else has said
    const back = note.by === undefined || note.by === by.name ? "" : `brings back that ${note.by} `;
    return `${back}${does}${at(tree, note.on)}: ${quoted(note.says)}`;
  });
  return [...lines, ...others];
}

/** The first of many changes, and how many more there are. */
function mostOf(did: readonly string[]): string[] {
  const rest = did.length - MOST_TOLD;
  return [...did.slice(0, MOST_TOLD), ...(rest > 0 ? [`and ${String(rest)} more changes`] : [])];
}

/** What somebody has done in one go, in a line. */
function told(kept: Kept, scene: Scene): string {
  const all = [...mostOf(kept.did.map(({ says }) => says)), ...remarksIn(kept, scene)];
  return `${kept.stroke.by.name}: ${all.join("; ")}`;
}

/** What the others have done since the agent was told last. */
function newsIn(scene: Scene): string[] {
  const { room, name, news, isMissed } = scene;
  if (isMissed) return ["too much has changed to say it one by one"];
  // A question whose box was there before one of these strokes, and isn't any more
  const gone = [...room.notes.values()].filter(
    (note) =>
      askedBy(note) === name &&
      !isSeen(room.tree, note) &&
      news.some(({ before }) => isSeen(before, note)),
  );
  return [
    ...news.map((kept) => told(kept, scene)),
    ...gone.map(
      ({ on }) => `Nobody has answered your question${at(room.tree, on)}: the box is gone.`,
    ),
  ];
}

/** Who else is there, what they have selected, and the agent's question while it's open. */
function hereIn({ room, name, others }: Scene): string[] {
  const names = new Set(others.map(({ by }) => by.name));
  const question = openQuestion(room, name);
  return [
    names.size === 0 ? "Nobody else is here." : `Here: ${[...names].join(", ")}`,
    ...others.flatMap(({ by, box }) =>
      box === undefined ? [] : [`${by.name} has selected ${short(room.tree, box)}`],
    ),
    ...(question
      ? [`Your question${at(room.tree, question.on)} is still open: ${quoted(question.says)}`]
      : []),
  ];
}

/** What the others have remarked, on the board itself and at the boxes that are there. */
function remarksOn({ room, name }: Scene, rows: readonly BoardRow[]): string[] {
  const { tree, notes } = room;
  const mine = openQuestion(room, name);
  const headings = rows.map(({ says }) => says);
  return [...notes.values()]
    .filter((note) => note !== mine && isSeen(tree, note))
    .filter((note) => note.at === undefined || !headings.includes(note.says))
    .map(({ by = "Somebody", on, says, asks }) => {
      return `${by}${asks === true ? " asks" : ""}${at(tree, on)}: ${quoted(says)}`;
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
    .filter((line) => line !== "");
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
export function lookAt(scene: Scene, title: string, page?: string): string {
  const { tree } = scene.room;
  const names = tree.boxes.map(({ name }) => name);
  if (page !== undefined && !names.includes(page)) {
    return `There's no page "${page}". The pages are: ${names.join(", ")}`;
  }
  const text = textOf(tree, new Set(page === undefined ? names : [page]));
  const rows = rowsOn(scene.room);
  const lines = page !== undefined || rows.length === 0 ? [] : sayRows(rows).split("\n");
  return [
    `The board ${quoted(title)}${page === undefined ? "" : `, only its page ${page}`}`,
    ...hereIn(scene),
    ...part("Remarks:", remarksOn(scene, rows)),
    ...part("Since you looked last:", newsIn(scene)),
    ...part("The pages lie in rows:", lines),
    "",
    text === "" ? "(It's empty.)" : text,
  ].join("\n");
}

/** What was wrong with which line of an agent's, in their order. */
export function wrongIn(wrong: readonly Wrong[]): string[] {
  return [...wrong]
    .sort((one, other) => one.line - other.line)
    .map(({ line, what }) => {
      // It's said by those who read the lines that draw, and they know nothing of a board
      const isUnknown = what.includes("A change starts with");
      const others = isUnknown ? ", and one for the board with line up, put or write" : "";
      return `line ${String(line)}: ${what}${others}`;
    });
}

/** What came of an agent's lines. */
export function answerOf(
  scene: Scene,
  did: readonly string[],
  wrong: readonly string[],
  misfits: readonly string[],
): string {
  return [
    ...(did.length === 0 ? ["Nothing was done."] : part("Done:", did)),
    ...part("Not done:", wrong),
    ...part("Doesn't fit:", misfits),
    ...part("Since you looked last:", newsIn(scene)),
  ].join("\n");
}

/** What a stroke has done that takes another one back. Where things lie again is told when that's all of it. */
function backIn({ stroke, did, besideBack }: Kept, words: readonly Note[]): string[] {
  const before = new Map(besideBack?.notes?.map(({ id, says }) => [id, says ?? ""]));
  const all = [
    ...did.map(({ says }) => says),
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
    ...part("Not taken back, because of what others have done since:", stays),
    ...part("Since you looked last:", newsIn(scene)),
  ].join("\n");
}

/** Something short, and what the others have done since. */
export function sayTo(scene: Scene, says: string): string {
  return [says, ...part("Since you looked last:", newsIn(scene))].join("\n");
}

/** What an agent hears first when it's its turn. */
export const YOUR_TURN = "It's your turn.";

/** It's the agent's turn: what the others have done, and the pages that have changed since. */
export function turnOf(scene: Scene, before: Tree): string {
  const { tree } = scene.room;
  const changed = tree.boxes.filter((box) => !before.boxes.includes(box)).map(({ name }) => name);
  return [
    YOUR_TURN,
    ...newsIn(scene),
    "",
    ...hereIn(scene),
    ...(changed.length === 0 ? [] : ["", "As it is now:", textOf(tree, new Set(changed))]),
  ].join("\n");
}

/** Nobody has done anything while the agent waited, for so many times by now. */
export function quietOf(scene: Scene, times: number, enough: number): string {
  const says =
    times < enough
      ? "Nobody has drawn yet. They may still be thinking, so wait again."
      : "Nobody has drawn for a while, so you can stop. Say that you'll go on when you're called.";
  return [sayTo(scene, says), ...hereIn(scene)].join("\n");
}
