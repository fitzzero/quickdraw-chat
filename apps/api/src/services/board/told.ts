/**
 * What an agent hears of the threads at a board, in words. What somebody has told it stands in
 * front of every answer, so it never passes over that. And it hears it once: nobody should be
 * told twice to make something bigger.
 */

import { find, short, type Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Matter, Said } from "./matters.js";
import { isIn, whereIs } from "./pins.js";
import { quoted, whose } from "./whose.js";

/** Whose ears these are. */
export interface Ear {
  readonly tree: Tree;
  /** All threads, the one with the newest word first. */
  readonly matters: readonly Matter[];
  /** The agent's name among the pages. */
  readonly name: string;
  /** Up to when it has heard everything. Without that, it has just come. */
  readonly known: number | undefined;
  /** A word that it has brought here itself, for its person. */
  readonly brought?: string | undefined;
}
/** A word that an agent hasn't heard. */
interface News {
  readonly matter: Matter;
  readonly word: Said;
}

/** So many words are told at once. The threads have the others. */
const MOST_TOLD = 20;
/** Of each open thread, a look at the board shows so many words, */
const LAST = 3;
/** and of so many threads. */
const MOST_THREADS = 20;

/** Which pins somebody means, by their numbers in brackets. */
const meantIn = (says: string): number[] =>
  [...says.matchAll(/\[(\d+)\]/gu)].map(([, n]) => Number(n));

/** What a thread points at, or only these of its pins: ", 1 = Home.Menu, 2 is gone". */
function pinsIn(tree: Tree, { pins }: Matter, only: readonly number[] = []): string {
  const some = pins.filter(({ n }) => only.includes(n));
  return (some.length > 0 ? some : pins)
    .map(({ n, spot }) => {
      const what = "on" in spot ? `= ${short(tree, spot.on, true)}` : "is gone";
      return `, ${String(n)} ${what}`;
    })
    .join("");
}

/** Whether an agent has got this matter since it was told something last. */
const isNewTo = ({ given }: Matter, { known = 0 }: Pick<Ear, "known">): boolean => given > known;

/** What the others have said to this agent since it was told something last: in its own threads. */
export function newsFor(ear: Omit<Ear, "tree">): News[] {
  const { matters, name, known = 0, brought } = ear;
  return matters
    .filter(({ helper, isDone }) => helper?.page === name && !isDone)
    .flatMap((matter) => {
      // Another agent may have had it before, and has done what somebody told it then
      const from = isNewTo(matter, ear) ? matter.heard : known;
      return matter.words
        .filter(({ when, id, page }) => when > from && page !== name && id !== brought)
        .map((word) => ({ matter, word }));
    })
    .sort((one, other) => one.word.when - other.word.when);
}

/** The threads in which a person has told it something, before or now. The one with the last word comes last. */
export function askedWith(before: readonly string[], news: readonly News[]): string[] {
  const now = news.flatMap(({ matter, word }) => (word.by.isAgent === true ? [] : [matter.id]));
  const all = [...before, ...now];
  return all.filter((thread, k) => all.lastIndexOf(thread) === k);
}

/** The question of an agent in a thread that no person has answered, up to this time. */
export function openQuestion({ words }: Matter, name: string, before = Infinity): Said | undefined {
  const until = words.filter(({ when }) => when < before);
  const question = until.filter(({ asks, page }) => asks === true && page === name).at(-1);
  const since = question?.when ?? 0;
  const isAnswered = until.some(({ when, by }) => when > since && by.isAgent !== true);
  return isAnswered ? undefined : question;
}

/** One word, as an agent is told. */
function told({ matter, word }: News, { tree, name }: Ear): string {
  const { by, says, pins, when } = word;
  const where = ` in ${quoted(matter.title)}${pinsIn(tree, matter, [...pins, ...meantIn(says)])}`;
  if (by.isAgent === true) return `${whose(by.name)} says${where}: ${quoted(says)}`;
  const question = openQuestion(matter, name, when);
  const what =
    question === undefined ? "tells you" : `answers your question ${quoted(question.says)}`;
  return `${whose(by.name)} ${what}${where}: ${quoted(says)}`;
}

const spoken = (name: string, { by, page, says, asks }: Said): string =>
  `${page === name ? "You" : whose(by.name)}${asks === true ? " asked" : ""}: ${quoted(says)}`;

/** What stands in front of an answer. An agent that has just got a thread also hears what was said there before. */
export function toldTo(ear: Ear): string[] {
  const news = newsFor(ear);
  const some = news.slice(-MOST_TOLD);
  const lines = some.map((one, k) => {
    const { matter, word } = one;
    const isFirst = some.findIndex((other) => other.matter === matter) === k;
    const before = matter.words.filter(({ when }) => when < word.when).slice(-LAST);
    const line = told(one, ear);
    if (!isFirst || !isNewTo(matter, ear) || before.length === 0) return line;
    return `${line}\n  Said there before: ${before.map((last) => spoken(ear.name, last)).join(" / ")}`;
  });
  const rest = news.length - some.length;
  return [...(rest > 0 ? [`${String(rest)} more words were said before these.`] : []), ...lines];
}

/** Whether a person has told this agent something. */
export const isTold = (ear: Omit<Ear, "tree">): boolean =>
  newsFor(ear).some(({ word }) => word.by.isAgent !== true);

/** What an agent hears once it has said something, or asked it, in this thread. */
export function saidIn(
  tree: Tree,
  matter: Matter,
  how: "asks" | "answers" | "goes on" | "begins",
): string {
  const where = `${quoted(matter.title)}${pinsIn(tree, matter, matter.words.at(-1)?.pins)}`;
  const read = "Everybody at the board can read it";
  return {
    asks: `Your question stands in ${where}, until a person answers it there.`,
    answers: `It answers what you were told in ${where}, so it stands there. ${read}.`,
    "goes on": `${read} in ${where}.`,
    begins: `It begins the thread ${where}. ${read} there.`,
  }[how];
}

/** What an agent hears once it has brought an answer to the board, from its person. */
export const broughtIn = (person: string, title: string): string =>
  `The answer of ${whose(person)} stands in ${quoted(title)} now.`;

/** The boxes that these words are about. */
export const boxesIn = (news: readonly News[]): string[] =>
  news.flatMap(({ matter, word }) => {
    const only = [...word.pins, ...meantIn(word.says)];
    const some = matter.pins.filter(({ n }) => only.includes(n));
    return (some.length > 0 ? some : matter.pins).flatMap(({ spot }) => whereIs(spot) ?? []);
  });

/** The open threads, for an agent that looks at a board. */
export function threadsIn({ tree, matters, name }: Ear): string[] {
  const open = matters.filter(({ isDone }) => !isDone);
  const rest = open.length - MOST_THREADS;
  return [
    ...open.slice(0, MOST_THREADS).flatMap((matter) => {
      const { title, by, helper, words } = matter;
      const others =
        helper === undefined ? "nobody is on it" : `${whose(helper.who.name)} is on it`;
      const taken = helper?.page === name ? "yours" : others;
      return [
        `${quoted(title)}, begun by ${whose(by.name)}, ${taken}${pinsIn(tree, matter)}`,
        ...words.slice(-LAST).map((word) => `  ${spoken(name, word)}`),
      ];
    }),
    ...(rest > 0 ? [`and ${String(rest)} more`] : []),
  ];
}

/** A title that is only the beginning of a word is longer than this (`titleOf` in `talk.ts`). */
const CUT = 30;

/**
 * Whether one title is in the other, and most of it. An agent may write "Ada: make this bigger", or
 * the whole first word of a thread whose title is only the beginning of that.
 */
function isNear(title: string, meant: string): boolean {
  const [beginning = "", ...rest] = title.split(/…$/u);
  if (rest.length > 0 && beginning.length > CUT && meant.includes(beginning)) return true;
  const [part, whole] = title.length < meant.length ? [title, meant] : [meant, title];
  return whole.includes(part) && 2 * part.length > whole.length;
}

/** The box whose address stands there for a title. A single word is a title, whatever else is called so. */
function boxFor(tree: Tree, title: string): string | undefined {
  try {
    return title.includes(".") ? find(tree, title).path : undefined;
  } catch {
    return undefined;
  }
}

/** Whether a thread points at this box, or at one around it. */
const isAbout = ({ pins }: Matter, box: string): boolean =>
  pins.some(({ spot }) => {
    const on = whereIs(spot);
    return on !== undefined && isIn(box, on);
  });

/**
 * The thread that an agent means: the one with this title, or else the one in which it was told
 * something last. When several have that title, it's its own one, or the newest. Of its own ones,
 * nearly the same title does as well, or the address of what it's about: a small model reads
 * "1 = Shop.List" beside a title, and writes that.
 */
export function threadFor(ear: Ear, title: string | undefined): Matter | undefined {
  const { tree, matters, name, known = 0 } = ear;
  const mine = matters.filter(({ helper }) => helper?.page === name);
  if (title !== undefined) {
    const meant = title.toLowerCase();
    const same = [...mine, ...matters].find((one) => one.title.toLowerCase() === meant);
    const near = same ?? mine.find((one) => isNear(one.title.toLowerCase(), meant));
    const box = near === undefined ? boxFor(tree, title) : undefined;
    return box === undefined ? near : mine.find((one) => isAbout(one, box));
  }
  const last = ({ words }: Matter): number =>
    words.filter(({ when, by }) => when <= known && by.isAgent !== true).at(-1)?.when ?? 0;
  const [first] = mine
    .filter((one) => !isNewTo(one, ear) && last(one) > 0)
    .sort((one, other) => last(other) - last(one));
  return first;
}
