/**
 * How large somebody has set all letters in their browser, and what a page of the quickdraw-ui app does then: how
 * large its words are, and whether one can still read each of them.
 */

import type { CDPSession, Page } from "playwright/test";
import { expect } from "./fixtures.js";

/** What a browser has as long as nobody has said anything, in pixels. */
const USUAL = 16;

const lines = new WeakMap<Page, CDPSession>();
/** Somebody sets them so many times as large. It stays for each page that this one loads. */
export async function setLetters(page: Page, by: number): Promise<void> {
  const line = lines.get(page) ?? (await page.context().newCDPSession(page));
  lines.set(page, line);
  const size = USUAL * by;
  await line.send("Page.setFontSizes", { fontSizes: { standard: size, fixed: size } });
}

interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
/** A box in which words stand, and what it does with those that reach beyond its edges, across and down. */
interface Around extends Edges {
  readonly flow: { readonly x: string; readonly y: string };
}
/** Words that one sees, in one element. */
interface Words {
  readonly says: string;
  /** How large the letters are, and how high a line is. */
  readonly size: string;
  readonly lines: readonly Edges[];
  /** One word after the other, and all the lines that it's in. */
  readonly each: readonly { readonly word: string; readonly lines: readonly Edges[] }[];
  /** From these words outwards, up to the window. */
  readonly around: readonly Around[];
  /** The page, or what lies on top of that and may cover it: a menu, a dialog or a note. */
  readonly layer: number;
  /** Whether a drawing says how wide these words are, so it isn't only their place that does. */
  readonly isNarrowed: boolean;
}
const wordsOn = (page: Page): Promise<Words[]> =>
  // oxlint-disable-next-line project/by-role-and-name -- only the browser knows where each line of words is
  page.evaluate(() => {
    const edgesOf = ({ left, top, right, bottom }: DOMRect): Edges => ({
      ...{ left, top, right, bottom },
    });
    const isGiven = (box: Element): boolean =>
      ["width", "max-width", "flex-basis"].some((what) =>
        /px$/u.test(String(box.computedStyleMap().get(what))),
      );
    const isAlone = (box: Element): boolean =>
      [...(box.parentElement?.children ?? [])].every(
        (one) => one === box || one.getBoundingClientRect().width === 0,
      );
    /** Whether somebody has said how wide these words are, or a box that has nothing else in it. */
    const isNarrowed = (box: Element): boolean =>
      isGiven(box) || (box.parentElement !== null && isAlone(box) && isNarrowed(box.parentElement));
    const all: Words[] = [];
    const layers: Element[] = [];
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node !== null; node = nodes.nextNode()) {
      const [text, element] = [node.textContent ?? "", node.parentElement];
      if (text.trim() === "") continue;
      if (element?.checkVisibility({ visibilityProperty: true }) !== true) continue;
      const linesOf = (from: number, to: number): Edges[] => {
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        return [...range.getClientRects()].filter(({ width }) => width > 0).map(edgesOf);
      };
      const boxes: Element[] = [];
      for (let box: Element | null = element; box !== null; box = box.parentElement) {
        boxes.push(box);
      }
      const isLayer = (box: Element): boolean => {
        const { position, overflowY } = getComputedStyle(box);
        return /fixed|absolute/u.test(position) || /auto|scroll/u.test(overflowY);
      };
      const layer = boxes.find(isLayer) ?? document.body;
      if (!layers.includes(layer)) layers.push(layer);
      const { fontSize, lineHeight } = getComputedStyle(element);
      all.push({
        ...{ says: text.trim(), size: `${fontSize}, ${lineHeight}`, layer: layers.indexOf(layer) },
        // Between two words there's nothing to see, and at the end of a line that can lie over something else
        lines: [...text.matchAll(/\S+/gu)].flatMap(({ 0: word, index }) =>
          linesOf(index, index + word.length),
        ),
        // Behind a hyphen, a word may go on in the next line
        each: [...text.matchAll(/[^\s-]+-*/gu)].map(({ 0: word, index }) => ({
          ...{ word, lines: linesOf(index, index + word.length) },
        })),
        isNarrowed: isNarrowed(element),
        around: boxes.map((box) => {
          const { overflowX: x, overflowY: y } = getComputedStyle(box);
          const isAll = box === document.documentElement;
          const window = new DOMRect(0, 0, innerWidth, innerHeight);
          const flow = isAll && x === "visible" ? { x: "hidden", y: "hidden" } : { x, y };
          return { ...edgesOf(isAll ? window : box.getBoundingClientRect()), flow };
        }),
      });
    }
    return all;
  });

/** Letters may reach a bit out of their line, and a browser counts in parts of a pixel. */
const SOME = 2;
const wide = ({ left, right }: Edges): number => right - left;
/** What two of them have in common, across and down. */
const shared = (a: Edges, b: Edges): Edges => ({
  ...{ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right) },
  ...{ top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) },
});

/** Whether a box hides some of this line in one of the two ways. Where one can scroll to it, it isn't hidden. */
function isCut(line: Edges, around: readonly Around[], way: "x" | "y"): boolean {
  const [from, to] = way === "x" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const isReached = around.findIndex(({ flow }) => /auto|scroll/u.test(flow[way]));
  return around
    .slice(0, isReached === -1 ? undefined : isReached)
    .filter(({ flow }) => flow[way] !== "visible")
    .some((box) => line[from] < box[from] - SOME || line[to] > box[to] + SOME);
}
const isInOne = ([first, ...others]: readonly Edges[]): boolean =>
  others.every(({ top }) => Math.abs(top - (first?.top ?? top)) < SOME);
function lieOverEachOther(one: Words, other: Words): boolean {
  if (one.layer !== other.layer) return false;
  return one.lines.some((a) =>
    other.lines.some((b) => {
      const both = shared(a, b);
      return wide(both) > SOME && both.bottom - both.top > (a.bottom - a.top) / 4;
    }),
  );
}
/**
 * All words on the page that one can't read as they are, and why. A word goes on in the next line when its place has no
 * room for all of it, and that's fine: in each font, there's an address that is too long for the menu. But a width that
 * a drawing gives to words alone has to be enough for each of them.
 */
export async function badWords(page: Page): Promise<string[]> {
  const all = await wordsOn(page);
  return all.flatMap((one, k) => [
    ...one.each
      .filter(({ lines: parts }) => one.isNarrowed && !isInOne(parts))
      .map(({ word }) => `“${word}” is in two lines`),
    ...(one.lines.some((line) => isCut(line, one.around, "x") || isCut(line, one.around, "y"))
      ? [`“${one.says}” is cut off`]
      : []),
    ...all
      .slice(k + 1)
      .filter((other) => lieOverEachOther(one, other))
      .map((other) => `“${one.says}” and “${other.says}” lie over each other`),
  ]);
}

/** All words that one sees on the page, and how large their letters and lines are, from its first picture on. */
export async function sizes(page: Page): Promise<string[]> {
  const isSeen = () =>
    // oxlint-disable-next-line project/by-role-and-name -- only the browser knows when that was
    page.evaluate(() => performance.getEntriesByType("paint").length > 0);
  await expect.poll(isSeen).toBe(true);
  return (await wordsOn(page)).map(({ says, size }) => `${says}: ${size}`);
}
