/**
 * What an agent can't see in a text: a box that sticks out of the one around it,
 * and words that don't fit. quickdraw-ui lays out a page as a board shows it.
 * It only has to be told how wide letters are, and there's no browser to ask. So
 * they are as wide as those of Arial here, and other fonts are a little off that.
 */

import { find, short, type Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Size } from "@fitzzero/quickdraw-ui/board";
import { bones } from "@fitzzero/quickdraw-ui/skin";
import {
  type Laid,
  layPage,
  newRuler,
  pathOf,
  rectOf,
  type States,
  type Widths,
} from "@fitzzero/quickdraw-ui/unstable";
import { createServiceLogger } from "../../utils/logger.js";
import { fieldOf } from "./states.js";

const logger = createServiceLogger("boardService");

type Cell = Laid["page"]["cells"][number];

const table = (widths: string): readonly number[] => widths.split(" ").map(Number);
/** From the space to ~, in thousandths of the font's size. */
const PLAIN = table(
  "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584",
);
const BOLD = table(
  "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584",
);
/** Every other letter. A sign of Chinese or Japanese is as wide as it's high. */
const [OTHER, SIGN] = [600, 1000];

/** An accent stands over its letter, and takes no room of its own. */
const ACCENTS = /\p{M}/gu;
const widths: Widths = (text, { size, weight }) => {
  const known = weight >= 600 ? BOLD : PLAIN;
  const letters = text.normalize("NFD").replace(ACCENTS, "");
  return Array.from(letters, (letter) => {
    const code = letter.codePointAt(0) ?? 0;
    return ((known[code - 32] ?? (code < 0x2e80 ? OTHER : SIGN)) * size) / 1000;
  }).reduce((sum, wide) => sum + wide, 0);
};
const ruler = newRuler(widths);

/** Less than this is a matter of the font. */
const LITTLE = 2;
/** These have their words on one line. So has a choice while it's closed, and an open one only says its first answer here. */
const ONE_LINE = new Set(["button", "link", "field", "choice", "toggle", "tick"]);
/** What stays together on a line. It can end behind a hyphen, and behind each Chinese or Japanese sign. */
const WORD = /[^\s\-\u3000-\u9fff\uff00-\uffef]+/gu;

const calls = ({ tree, page }: Laid, { at }: Cell): string => short(tree, pathOf(page, at));

/** Which box is too small: the next one, from here outwards, whose size the drawing gives. */
function because(laid: Laid, cell: Cell, way: 0 | 1): string {
  const around = laid.page.cells[cell.up];
  if (cell.size[way] < 0 && around !== undefined) return because(laid, around, way);
  const { wide, high } = rectOf(laid.part, cell.at);
  const size = way === 0 ? `${String(Math.round(wide))} wide` : `${String(Math.round(high))} high`;
  return `${calls(laid, cell)} is only ${size}`;
}

/** Something that doesn't fit. */
interface Misfit {
  /** Which box is too small, and which way. */
  readonly key: string;
  readonly by: number;
  readonly says: string;
}

/** Whether a box sticks out of the one around it, to the right or below. */
function sticksOut(laid: Laid, cell: Cell): Misfit[] {
  const around = laid.page.cells[cell.up];
  if (around === undefined) return [];
  const [own, outer] = [rectOf(laid.part, cell.at), rectOf(laid.part, around.at)];
  const right = own.x + own.wide - outer.x - outer.wide;
  const below = own.y + own.high - outer.y - outer.high;
  return ([0, 1] as const).flatMap((way) => {
    const [by, where] = way === 0 ? [right, "to the right"] : [below, "below"];
    // A box that scrolls can hold more than fits. A row whose boxes go on in the next line scrolls down
    const isMeant =
      around.box.scrolls === true && (around.box.wraps === true ? 1 : around.along) === way;
    if (by <= LITTLE || isMeant) return [];
    const what = `${calls(laid, cell)} sticks out of ${calls(laid, around)}`;
    const says = `${what} by ${String(Math.round(by))} ${where}: ${because(laid, around, way)}`;
    return [{ key: `${String(around.at)} ${where}`, by, says }];
  });
}

/** Whether a box is too small for its words. */
function tooSmall(laid: Laid, cell: Cell): Misfit[] {
  const { at, box, holds, look } = cell;
  const words = laid.part.words[at] ?? "";
  if (words === "" || holds) return [];
  const isOneLine = ONE_LINE.has(box.kind ?? "");
  const pieces = isOneLine ? [words] : (words.match(WORD) ?? []);
  const lines = isOneLine ? 1 : ruler.linesOf(laid.part, at).length;
  const { wide, high } = rectOf(laid.part, at);
  const wider =
    Math.max(0, ...pieces.map((piece) => widths(piece, look.words))) +
    (look.padX * 2 + look.lead + look.tail - wide);
  const higher = lines * look.words.line + look.padY * 2 - high;
  // With more room to the right, they may take fewer lines
  const [by, how, way] =
    wider > LITTLE ? ([wider, "wide", 0] as const) : ([higher, "high", 1] as const);
  if (by <= LITTLE) return [];
  const what = `the words in ${calls(laid, cell)} are ${String(Math.round(by))} too ${how}`;
  return [{ key: `${String(at)} ${how}`, by, says: `${what}: ${because(laid, cell, way)}` }];
}

/**
 * A page as a board shows it, or undefined when that fails. The agent's lines are
 * drawn by then, so its answer has to come all the same.
 */
function laidOut(tree: Tree, name: string, states: States = new Map()): Laid | undefined {
  try {
    return layPage(tree, name, { skin: bones, ruler, states });
  } catch (error) {
    logger.warn("A page couldn't be laid out", { page: name, error });
    return undefined;
  }
}

/** A phone. */
const USUAL: Size = { wide: 390, high: 844 };

/** How large a page is on a board. It grows with what's in it, and its own numbers are only the least. */
export function sizeOf(page: string, tree: Tree): Size {
  const laid = laidOut(tree, page);
  if (laid === undefined) return USUAL;
  const { wide, high } = rectOf(laid.part, 0);
  return { wide, high };
}

/** A page has so many looks at most, and no more than these when it has many boxes. */
const [LOOKS, CELLS] = [24, 4000];

/** The part that a box repeats, by its address, or the box itself. */
function partAt(tree: Tree, path: string, { same }: Cell["box"]): string {
  const part = same === undefined ? undefined : find(tree, same);
  return part === undefined ? path : partAt(tree, part.path, part.box);
}

/** The address of a box where it's written. What is in a part that is used again stands only there. */
function writtenAt(laid: Laid, { box, within }: Cell): string {
  const { tree, page } = laid;
  const outer = page.cells[within];
  const path = outer === undefined ? page.screen : `${writtenAt(laid, outer)}.${box.name}`;
  return partAt(tree, path, box);
}

/**
 * Whether a box is in this state here: by itself, or because somebody has chosen it. Several can hold at once.
 *
 * quickdraw-ui, to go with a later version: it knows that itself, but exports no function for it.
 */
function hasState({ part }: Laid, at: number, state: string): boolean {
  const { is, with: others }: { is?: unknown; with?: unknown } = part.given[at] ?? {};
  return is === state || (Array.isArray(others) && others.includes(state));
}

/**
 * The address of a box, and a state that it doesn't show here. For a field, it goes on with where its text stands and
 * what that needs there: a field can have several texts, each in another state of the form.
 */
type Hidden = readonly [path: string, is: string, ...text: string[]];

/**
 * What one doesn't see here because its box shows another state.
 * What needs several states of that box is there on a board as soon as one looks at one that nothing else needs alone.
 * What is wrong with a field is a state of the field. One only sees it where the field is, and while all else holds
 * that its text needs. A text that lies on top needs nothing else on a board.
 */
function hiddenOn(laid: Laid): Hidden[] {
  const { cells } = laid.page;
  const { isThere } = laid.part;
  return cells.flatMap(({ at, box, field = -1, within }) => {
    const outer = cells[within];
    if (isThere[at] || outer === undefined || !isThere[within]) return [];
    const home = writtenAt(laid, outer);
    const states = [box.onlyIn ?? []].flat();
    const others = states.filter((is) => fieldOf(box, is) === undefined);
    const needs = box.over === undefined ? others : [];
    const isReady = isThere[field] && needs.every((is) => hasState(laid, within, is));
    return states.flatMap((is): Hidden[] => {
      const wrong = fieldOf(box, is);
      if (wrong === undefined) return [[home, is]];
      return isReady ? [[wrong, is, home, ...needs]] : [];
    });
  });
}

/**
 * A page as one sees it at first, and then with each other state of each box, while the others
 * stay as they are at first. A box in there can have states of its own.
 */
function* looksAt(tree: Tree, name: string): Generator<Laid> {
  const all: States[] = [new Map()];
  const known = new Set<string>();
  for (const states of all) {
    const laid = laidOut(tree, name, states);
    if (laid === undefined) return;
    yield laid;
    const most = Math.min(LOOKS, CELLS / laid.page.cells.length);
    for (const [path, is, ...text] of hiddenOn(laid)) {
      const look = [path, is, ...text].join(": ");
      if (!known.has(look) && all.length < most) all.push(new Map([...states, [path, { is }]]));
      known.add(look);
    }
  }
}

/** Which states somebody has to choose to see this. Nothing for what one sees at first. */
function whenIn({ tree, means: { states = new Map() } }: Laid): string {
  const chosen = [...states].map(([path, { is = "" }]) => `${short(tree, path)} is "${is}"`);
  return chosen.length === 0 ? "" : `when ${chosen.join(" and ")}, `;
}

/**
 * What doesn't fit on one page. Of what sticks out of a box, the farthest is enough. In another
 * state, that has to be farther than before.
 */
function misfitsOn(tree: Tree, name: string): string[] {
  const told = new Map<string, number>();
  return [...looksAt(tree, name)].flatMap((laid) => {
    const shown = laid.page.cells.filter(({ at }) => laid.part.isThere[at]);
    const found = new Map<string, Misfit>();
    const all = [
      ...shown.flatMap((cell) => sticksOut(laid, cell)),
      ...shown.flatMap((cell) => tooSmall(laid, cell)),
    ];
    for (const one of all) if (one.by > (found.get(one.key)?.by ?? 0)) found.set(one.key, one);
    const news = [...found.values()].filter(({ key, by }) => by > (told.get(key) ?? 0) + LITTLE);
    for (const { key, by } of news) told.set(key, by);
    return news.map(({ says }) => `${whenIn(laid)}${says}`);
  });
}

/** So much of it is told at most. */
const MOST = 6;

/** What doesn't fit on the pages that a stroke has changed. What is new comes first. */
export function misfits(before: Tree, after: Tree): string[] {
  const names = after.boxes.filter((box) => !before.boxes.includes(box)).map(({ name }) => name);
  const on = (tree: Tree): string[] =>
    tree.boxes.flatMap(({ name }) => (names.includes(name) ? misfitsOn(tree, name) : []));
  const old = new Set(on(before));
  const all = on(after);
  return [...all.filter((one) => !old.has(one)), ...all.filter((one) => old.has(one))].slice(
    0,
    MOST,
  );
}
