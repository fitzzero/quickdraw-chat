/**
 * The first picture of a page of the quickdraw-ui app: how one holds its scripts back, and compares what one
 * sees until then with what is there after that.
 */

import type { Page } from "playwright/test";
import type { LookName } from "../web-experimental/src/looks/names.js";
import { addressOf, expect, test } from "./fixtures.js";
import { barsOf, drawnBy, isTaken, places } from "./pages-steps.js";

/** What this device keeps before a page is opened. Without a look, it's the usual one. */
interface Kept {
  readonly look?: LookName | undefined;
  readonly ink?: string;
  readonly light?: "day" | "night";
}
export async function keeps(page: Page, kept: Kept): Promise<void> {
  await page.addInitScript(
    (all) => {
      for (const [what, value] of all) {
        if (value === undefined) localStorage.removeItem(`quickdraw-${what}`);
        else localStorage.setItem(`quickdraw-${what}`, value);
      }
    },
    Object.entries<string | undefined>({ ...kept }),
  );
}

/** What a page writes down about itself while it loads. */
interface Seen {
  /** Colors that were on their way to where they belong. */
  readonly glides: string[];
  /** Whether one saw the logo, and whether that was gone again after that. */
  hasLogo: boolean;
  hasLost: boolean;
}
export async function watchLoads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: Seen = { glides: [], hasLogo: false, hasLost: false };
    Object.assign(globalThis, { seen });
    document.addEventListener("transitionrun", ({ propertyName }) =>
      seen.glides.push(propertyName),
    );
    const look = (): void => {
      const logo = document.querySelector<HTMLImageElement>("#page img");
      const isDrawn = logo?.closest('[data-picture="there"]') !== null;
      const isSeen = logo?.checkVisibility() === true && logo.complete;
      const isThere = isSeen && (isDrawn || getComputedStyle(logo).opacity === "1");
      seen.hasLost ||= seen.hasLogo && !isThere;
      seen.hasLogo ||= isThere;
      requestAnimationFrame(look);
    };
    look();
  });
}
export const seenOn = (page: Page): Promise<unknown> =>
  // oxlint-disable-next-line project/by-role-and-name -- what comes and goes within a few frames
  page.evaluate(() => Reflect.get(globalThis, "seen") as unknown);

/** Opens a page whose server says nothing, so it only knows what it brings along. */
export async function openSilent(page: Page, path: string): Promise<void> {
  // However long this takes on a busy computer, nothing says so (`SLOW` in src/pages/frame.ts)
  await page.addInitScript(() => {
    const later = globalThis.setTimeout.bind(globalThis);
    const soon = (what: () => void, wait = 0) => (wait === 2500 ? 0 : later(what, wait));
    Object.assign(globalThis, { setTimeout: soon });
  });
  await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
  await page.route(/\/auth\/providers/u, () => undefined);
  await page.goto(addressOf(path), { waitUntil: "commit" });
}
/** What waits for `held` goes on when somebody says so. */
export function gate(): { readonly held: Promise<void>; readonly letGo: () => void } {
  const line = { letGo: (): void => undefined };
  const held = new Promise<void>((go) => {
    line.letGo = go;
  });
  return {
    held,
    letGo: () => {
      line.letGo();
    },
  };
}
/** No script of this page comes until somebody calls `letGo`, and then that waits until it has the page. */
export async function holdScripts(page: Page): Promise<{ readonly letGo: () => Promise<void> }> {
  const { held, letGo } = gate();
  await page.route(/\/_ui\/.+\.js/u, async (route) => {
    await held;
    await route.continue();
  });
  return {
    letGo: async () => {
      await expect(drawnBy(page, "the build")).toHaveCount(1);
      letGo();
      await isTaken(page);
    },
  };
}
/** From now on, the HTML of this page is from another build, so its script writes the page itself. */
export async function comesFromAnother(
  page: Page,
  address: string,
  as: (html: string) => string = (html) => html,
): Promise<void> {
  await page.route(address, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/data-built="\w+"/u, 'data-built="older"');
    await route.fulfill({ response, body: as(html) });
  });
}
/** Lays a patch over each word, each field's hint and each edge between two pixels, or takes them away again. */
const coverWords = (page: Page, isCovered: boolean): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- for a picture of all the rest
  page.evaluate((covers) => {
    document.querySelector("#patches")?.remove();
    const root = document.querySelector("#page");
    if (!covers || root === null) return;
    const all = [...root.querySelectorAll("input")].map((field) => {
      const { x, y, width, height } = field.getBoundingClientRect();
      return new DOMRect(x + 4, y + 4, width - 8, height - 8);
    });
    const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(words.currentNode);
      all.push(...range.getClientRects());
    }
    // How wide a button is depends on its words, so where one begins between two pixels, its edge can
    // be on either of them, too
    for (const button of root.querySelectorAll("a, button")) {
      const { left, right, top, height } = button.getBoundingClientRect();
      const between = [left, right].filter((x) => !Number.isInteger(x));
      all.push(...between.map((x) => new DOMRect(x, top, 0, height)));
    }
    const patches = document.createElement("div");
    patches.id = "patches";
    for (const { left, top, right, bottom } of all) {
      const patch = document.createElement("div");
      // One pixel more on each side, because letters stand between two
      const [x, y] = [Math.floor(left) - 1, Math.floor(top) - 1];
      const size = `width:${Math.ceil(right) + 1 - x}px;height:${Math.ceil(bottom) + 1 - y}px`;
      patch.style.cssText = `position:fixed;z-index:9;left:${x}px;top:${y}px;${size};background:gray`;
      patches.append(patch);
    }
    document.body.append(patches);
  }, isCovered);

/**
 * Looks at a page. What comes back says whether it's still the same. A browser may put letters on whole
 * pixels, and the engine never does. So where words begin between two, which depends on the font, a few
 * hundred pixels are a little lighter or darker. Of all the rest, nearly every pixel has to be the same:
 * one line around a small button would be 100.
 */
export async function lookAt(
  page: Page,
  name: string,
  called = "it",
): Promise<() => Promise<void>> {
  const title = page.getByRole("heading", { name, exact: true });
  const isThere = expect(title.or(page.getByRole("textbox", { name, exact: true })));
  const all = async () => ({
    ...{ name: await page.title(), bars: await barsOf(page), places: await places(page) },
  });
  const pictures = [
    [`${called} before.png`, false, 600],
    [`${called} without words.png`, true, 40],
  ] as const;
  await isThere.toBeVisible();
  const before = await all();
  for (const [picture, isCovered] of pictures) {
    await coverWords(page, isCovered);
    await page.screenshot({ path: test.info().snapshotPath(picture) });
  }
  await coverWords(page, false);
  return async () => {
    await isThere.toBeVisible();
    expect(await all()).toEqual(before);
    for (const [picture, isCovered, maxDiffPixels] of pictures) {
      await coverWords(page, isCovered);
      await expect.soft(page).toHaveScreenshot(picture, { maxDiffPixels });
    }
    await coverWords(page, false);
  };
}
