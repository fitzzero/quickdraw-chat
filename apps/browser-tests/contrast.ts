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
interface Words {
  readonly says: string;
  readonly ink: readonly number[];
  readonly lines: readonly (readonly [left: number, top: number, right: number, bottom: number])[];
}

/** Says where all words are that one sees, and takes them away until `showWords`. */
function hideWords(hand: Hand | undefined): Words[] {
  const isNow = (rules: string): string => rules.replaceAll(hand ?? "", ":not(x)");
  const sheets = hand === undefined ? [] : document.querySelectorAll("style[data-colors]");
  const add = (rules: string, media = ""): void => {
    const sheet = document.createElement("style");
    Object.assign(sheet, { media, textContent: rules });
    sheet.dataset.check = "";
    document.head.append(sheet);
  };
  // Nothing glides there: each color counts as it is in the end
  add("*,*::before,*::after{transition:none!important}");
  for (const sheet of sheets) {
    // The rules for both at once come after those for one of them
    const rules = isNow((sheet.textContent ?? "").replaceAll(":not(:has(:active))", ""));
    add(rules, sheet.getAttribute("media") ?? "");
  }
  const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const inkOf = (color: string): number[] => {
    pen?.clearRect(0, 0, 1, 1);
    if (pen) pen.fillStyle = color;
    pen?.fillRect(0, 0, 1, 1);
    return [...(pen?.getImageData(0, 0, 1, 1).data ?? [])];
  };
  /** Another box can lie over it, or it's scrolled away. */
  const isSeen = (element: Element, x: number, y: number): boolean => {
    const there = document.elementFromPoint(x, y);
    return there !== null && (element.contains(there) || there.contains(element));
  };
  const all: Words[] = [];
  const take = (
    element: Element,
    says: string,
    rects: readonly DOMRect[],
    pseudo?: string,
  ): void => {
    // Whatever nobody can use may be paler
    if (!element.checkVisibility() || element.closest(":disabled") !== null) return;
    const lines = rects.filter(({ left, top, right, bottom, height }) =>
      [left + 1, (left + right) / 2, right - 1].every((x) =>
        [top + height / 4, bottom - height / 4].every((y) => isSeen(element, x, y)),
      ),
    );
    if (lines.length === 0) return;
    all.push({
      says,
      ink: inkOf(getComputedStyle(element, pseudo).color),
      lines: lines.map(({ left, top, right, bottom }) => [left, top, right, bottom] as const),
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
  for (const field of document.querySelectorAll<HTMLInputElement>("input, textarea")) {
    const { x, y, width, height } = field.getBoundingClientRect();
    const pseudo = field.value === "" ? "::placeholder" : undefined;
    take(
      field,
      field.placeholder,
      [new DOMRect(x + 14, y + height / 2 - 8, width - 28, 16)],
      pseudo,
    );
  }
  // The letter in the place of a face stands in no element
  for (const face of document.querySelectorAll<HTMLElement>(
    "[data-letter]:not([data-letter=''])",
  )) {
    const { x, y, width, height } = face.getBoundingClientRect();
    const middle = new DOMRect(x + width / 2 - 7, y + height / 2 - 7, 14, 14);
    take(face, `${face.dataset.letter ?? ""}, in the place of a face`, [middle], "::before");
  }
  const none =
    "color:transparent!important;text-shadow:none!important;caret-color:transparent!important";
  add(`#page *,#page ::before,#page ::placeholder{${none}}`);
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

/** All words on the page as it is right now that one can't read well enough, and why. */
export async function paleWords(page: Page, hand?: Hand): Promise<readonly string[]> {
  const words = await page.evaluate(hideWords, hand);
  const picture = (await page.screenshot()).toString("base64");
  await page.evaluate(showWords);
  const pale = await page.evaluate(findPale, [picture, words, ENOUGH] as const);
  // Without any words, there's nothing to say about them
  return words.length === 0 ? ["There are no words on this page"] : [...new Set(pale)];
}
