/**
 * How well one can read the words of a page of the quickdraw-ui app, measured in a picture: it's taken
 * without the words, and each pixel behind a word counts. So shadows, light and whatever one sees through
 * are in there, too. The browser itself has to draw the page for that (`withoutCard`).
 */

import type { Page } from "playwright/test";

/** So much lighter or darker than what is behind them, words can be read (WCAG, level AA). */
const ENOUGH = 4.5;

/** From the next load on, there's no graphics card for a page. Then it is what its HTML says. */
export async function withoutCard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { prototype } = HTMLCanvasElement;
    // oxlint-disable-next-line typescript/unbound-method -- the proxy hands on whose method it is
    prototype.getContext = new Proxy(prototype.getContext, {
      apply: (own, canvas, asked: readonly unknown[]): unknown =>
        String(asked[0]).startsWith("webgl") ? null : Reflect.apply(own, canvas, asked),
    });
  });
}

/** What somebody does with their hand. In the style sheets, a box asks for that, and here all of them say yes. */
type Hand = ":hover" | ":active";
/** A part of the window, in pixels. */
export type Area = readonly [left: number, top: number, right: number, bottom: number];
interface Words {
  readonly says: string;
  readonly ink: readonly number[];
  readonly lines: readonly Area[];
  /** They stand on the page itself, so anything of its ground can be behind them. */
  readonly isOnPage: boolean;
}

/** Nothing glides any more, and all of it looks as below this hand. Until `showWords`. */
function layHand(hand: Hand | undefined): void {
  const add = (rules: string, media = ""): void => {
    const sheet = document.createElement("style");
    Object.assign(sheet, { media, textContent: rules });
    sheet.dataset.check = "";
    document.head.append(sheet);
  };
  add("*,*::before,*::after{transition:none!important}");
  if (hand === undefined) return;
  // But a phone has no mouse, and `(hover:hover)` still has to ask for that
  const asks = new RegExp(`(?<!\\(hover)${hand}`, "gu");
  for (const sheet of document.querySelectorAll("style[data-colors]")) {
    // The rules for both at once come after those for one of them
    const rules = (sheet.textContent ?? "").replaceAll(":not(:has(:active))", "");
    add(rules.replaceAll(asks, ":not(x)"), sheet.getAttribute("media") ?? "");
  }
}

/** What `hideWords` looks at a page with. */
function makeEyes() {
  const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const inkOf = (color: string): number[] => {
    pen?.clearRect(0, 0, 1, 1);
    if (pen) pen.fillStyle = color;
    pen?.fillRect(0, 0, 1, 1);
    return [...(pen?.getImageData(0, 0, 1, 1).data ?? [])];
  };
  /** What scrolls cuts off whatever is in it, and has its own edge there. */
  const cutOff = (element: Element, rects: readonly DOMRect[]): readonly DOMRect[] => {
    let [left, top, right, bottom] = [0, 0, innerWidth, innerHeight];
    for (let one: Element | null = element; one !== null; one = one.parentElement) {
      if (getComputedStyle(one).overflow === "visible") continue;
      const edge = one.getBoundingClientRect();
      [left, top] = [Math.max(left, edge.left + 2), Math.max(top, edge.top + 2)];
      [right, bottom] = [Math.min(right, edge.right - 2), Math.min(bottom, edge.bottom - 2)];
    }
    return rects.flatMap((rect) => {
      const [x, y] = [Math.max(left, rect.left), Math.max(top, rect.top)];
      const [width, height] = [Math.min(right, rect.right) - x, Math.min(bottom, rect.bottom) - y];
      return width > 2 && height > 2 ? [new DOMRect(x, y, width, height)] : [];
    });
  };
  const part = (left: number, top: number, right: number, bottom: number): DOMRect =>
    new DOMRect(left, top, right - left, bottom - top);
  /** Another box can lie over a line, or over a part of it: what is left to see then. */
  const uncovered = (element: Element, line: DOMRect): readonly DOMRect[] => {
    const { left, top, right, bottom } = line;
    for (const x of [left + 1, (left + right) / 2, right - 1]) {
      // Up to its edges: the looks at home can lie over the last pixel of a line alone
      for (const y of [Math.ceil(top), Math.ceil(bottom) - 1]) {
        const there = document.elementFromPoint(x, y);
        if (there === null) return [];
        if (element.contains(there) || there.contains(element)) continue;
        const over = there.getBoundingClientRect();
        // This pixel goes in any case: the side of a button sticks out of its box
        return [
          part(left, top, right, Math.floor(Math.min(over.top, y))),
          part(left, Math.max(over.bottom, y + 1), right, bottom),
          part(left, top, Math.floor(Math.min(over.left, x)), bottom),
          part(Math.max(over.right, x + 1), top, right, bottom),
        ].flatMap((rest) => (rest.width > 2 && rest.height > 2 ? uncovered(element, rest) : []));
      }
    }
    return [line];
  };
  /** Only the ground of the page is behind it, and no card, button or bar. */
  const isOnPage = (element: Element): boolean => {
    // The box around the whole page has a fill of its own in the bones
    for (let one = element; !one.matches(".qd > *"); ) {
      const { backgroundColor, backgroundImage } = getComputedStyle(one);
      if (backgroundImage !== "none" || inkOf(backgroundColor)[3] !== 0) return false;
      if (one.parentElement === null) return false;
      one = one.parentElement;
    }
    return true;
  };
  return { inkOf, cutOff, uncovered, isOnPage };
}

/** Says where all words are that one sees, and takes them away until `showWords`. */
function hideWords(eyes: ReturnType<typeof makeEyes>): Words[] {
  const all: Words[] = [];
  const take = (
    element: Element,
    says: string,
    rects: readonly DOMRect[],
    pseudo?: string,
  ): void => {
    // Whatever nobody can use may be paler, also what lies behind a question
    if (!element.checkVisibility() || element.closest(":disabled, [inert]") !== null) return;
    const lines = eyes.cutOff(element, rects).flatMap((line) => eyes.uncovered(element, line));
    if (lines.length === 0) return;
    all.push({
      says,
      ink: eyes.inkOf(getComputedStyle(element, pseudo).color),
      lines: lines.map(({ left, top, right, bottom }) => [left, top, right, bottom] as const),
      isOnPage: eyes.isOnPage(element),
    });
  };
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = words.nextNode(); node !== null; node = words.nextNode()) {
    const text = node.textContent?.trim() ?? "";
    // A picture such as 🐍 has colors of its own
    if (text === "" || /^\p{Extended_Pictographic}/u.test(text) || !node.parentElement) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    take(node.parentElement, text, [...range.getClientRects()]);
  }
  for (const field of document.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >("input, textarea, select")) {
    const { x, y, width, height } = field.getBoundingClientRect();
    const isChoice = field instanceof HTMLSelectElement;
    const says = isChoice ? (field.selectedOptions[0]?.text ?? "") : field.placeholder;
    const pseudo = !isChoice && field.value === "" ? "::placeholder" : undefined;
    take(field, says, [new DOMRect(x + 14, y + height / 2 - 8, width - 28, 16)], pseudo);
  }
  // The letter in the place of a face stands in no element
  for (const face of document.querySelectorAll<HTMLElement>(
    "[data-letter]:not([data-letter=''])",
  )) {
    const { x, y, width, height } = face.getBoundingClientRect();
    const middle = new DOMRect(x + width / 2 - 7, y + height / 2 - 7, 14, 14);
    take(face, `${face.dataset.letter ?? ""}, in the place of a face`, [middle], "::before");
  }
  const sheet = document.createElement("style");
  const none =
    "color:transparent!important;text-shadow:none!important;caret-color:transparent!important";
  sheet.textContent = `#page *,#page ::before,#page ::placeholder{${none}}`;
  sheet.dataset.check = "";
  document.head.append(sheet);
  return all;
}
function showWords(): void {
  for (const sheet of document.querySelectorAll("style[data-check]")) sheet.remove();
}

/** For each of these words the pixel behind it with the least contrast, when that's not enough. */
async function findPale([picture, words, enough]: readonly [string, readonly Words[], number]) {
  const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
  pen?.drawImage(image, 0, 0);
  const pixels = pen?.getImageData(0, 0, image.width, image.height).data ?? [];
  const scale = image.width / innerWidth;
  const part = (one: number): number =>
    one <= 10 ? one / 3294.6 : ((one / 255 + 0.055) / 1.055) ** 2.4;
  const lightOf = ([r = 0, g = 0, b = 0]: readonly number[]): number =>
    0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
  const hex = (color: readonly number[]): string =>
    `#${color.map((one) => one.toString(16).padStart(2, "0")).join("")}`;
  const pale: string[] = [];
  for (const { says, ink, lines } of words) {
    const seen = (ink[3] ?? 0) / 255;
    const behind = new Map<string, number[]>();
    for (const [left, top, right, bottom] of lines) {
      for (let y = Math.ceil(top * scale); y < Math.min(image.height, bottom * scale); y += 1) {
        for (let x = Math.ceil(left * scale); x < Math.min(image.width, right * scale); x += 1) {
          const at = (y * image.width + x) * 4;
          const color = [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0];
          behind.set(hex(color), color);
        }
      }
    }
    let worst = { by: 21, why: "" };
    for (const [name, color] of behind) {
      const own = color.map((one, k) => Math.round(one * (1 - seen) + (ink[k] ?? 0) * seen));
      const [a, b] = [lightOf(own), lightOf(color)];
      const by = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (by < worst.by) worst = { by, why: `${hex(own)} on ${name}` };
    }
    if (worst.by < enough) pale.push(`“${says}” has ${worst.by.toFixed(2)} to 1, ${worst.why}`);
  }
  return pale;
}

/** Takes the words away, and says where they were. */
async function takeWords(page: Page): Promise<readonly Words[]> {
  return page.evaluate(hideWords, await page.evaluateHandle(makeEyes));
}

/**
 * All words on the page as it is right now that one can't read well enough, and why. Those that stand on
 * the page itself are measured on this part of its `ground`, too, as if one had scrolled them there.
 */
export async function paleWords(
  page: Page,
  hand?: Hand,
  ground?: Area,
): Promise<readonly string[]> {
  await page.evaluate(layHand, hand);
  const words = (await takeWords(page)).map((one) =>
    ground !== undefined && one.isOnPage ? { ...one, lines: [...one.lines, ground] } : one,
  );
  const picture = (await page.screenshot()).toString("base64");
  await page.evaluate(showWords);
  const pale = await page.evaluate(findPale, [picture, words, ENOUGH] as const);
  // Without any words, there's nothing to say about them
  if (words.length === 0) return ["There are no words on this page"];
  if (ground !== undefined && !words.some(({ isOnPage }) => isOnPage)) {
    return ["No words stand on the page itself"];
  }
  return [...new Set(pale)];
}

/** Some of the words on a page, and their colors. The browser has to draw the page for that, too. */
export async function wordsOn(
  page: Page,
  isMeant: (says: string) => boolean,
): Promise<readonly Words[]> {
  const words = await takeWords(page);
  await page.evaluate(showWords);
  return words.filter(({ says }) => isMeant(says));
}
/** Which of them one couldn't read well enough if they stood in this area, and why. The engine can draw this page. */
export async function paleIn(
  page: Page,
  words: readonly Words[],
  area: Area,
): Promise<readonly string[]> {
  const picture = (await page.screenshot()).toString("base64");
  const there = words.map((one) => ({ ...one, lines: [area] }));
  const pale = await page.evaluate(findPale, [picture, there, ENOUGH] as const);
  return words.length === 0 ? ["There are no such words"] : pale;
}
