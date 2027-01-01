/**
 * The first picture of a page of the quickdraw-ui app: how one holds its scripts back, and compares what one
 * sees until then with what is there after that.
 */

import type { Page } from "playwright/test";
import type { LookName } from "../web-experimental/src/looks/names.js";
import { addressOf, expect, test } from "./fixtures.js";
import { barsOf, drawnBy, isDrawing, isTaken, places } from "./pages-steps.js";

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
      const hasCome = isSeen && (isDrawn || getComputedStyle(logo).opacity === "1");
      seen.hasLost ||= seen.hasLogo && !hasCome;
      seen.hasLogo ||= hasCome;
      requestAnimationFrame(look);
    };
    look();
  });
}
export const seenOn = (page: Page): Promise<unknown> =>
  // oxlint-disable-next-line project/by-role-and-name -- what comes and goes within a few frames
  page.evaluate(() => Reflect.get(globalThis, "seen") as unknown);

/**
 * All scripts of the next page come but the one with these words, which is the page's own. `isKnown` ends once the server
 * has said who is here.
 */
export async function holdPage(
  page: Page,
  words: string,
): Promise<{ readonly isKnown: Promise<unknown>; readonly letGo: () => void }> {
  const { held, letGo } = gate();
  await page.route(/\/_ui\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(words)) await held;
    await route.fulfill({ response });
  });
  const isHello = ({ payload }: { readonly payload: string | Buffer }): boolean =>
    payload.includes("qd:hello");
  const isKnown = page
    .waitForEvent("websocket")
    .then((line) => line.waitForEvent("framereceived", isHello));
  return { isKnown, letGo };
}

/** A document of its own. So whoever comes back from there gets the page anew. */
export const ELSEWHERE = "/board";
/** Somebody comes to this page, and its script takes long. */
export const WAYS = {
  "for the first time": async (page: Page, address: string) => {
    const scripts = await holdScripts(page);
    await page.goto(address, { waitUntil: "commit" });
    return scripts;
  },
  "after loading it again": async (page: Page, address: string) => {
    await beThere(page, address);
    const scripts = await holdScripts(page);
    await page.reload({ waitUntil: "commit" });
    return scripts;
  },
  "after coming back": async (page: Page, address: string) => {
    await beThere(page, address);
    await page.goto(addressOf(ELSEWHERE));
    const scripts = await holdScripts(page);
    await page.goBack({ waitUntil: "commit" });
    return scripts;
  },
} as const;
/** The browser keeps where somebody was on a page, and what had the focus there. */
async function beThere(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await isTaken(page);
  await page.getByRole("button", { name: "Standard app" }).focus();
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
/** No script of this page comes until somebody calls `letGo`, and then that waits until quickdraw-ui draws it. */
export async function holdScripts(page: Page): Promise<{ readonly letGo: () => Promise<void> }> {
  const { held, letGo } = gate();
  await page.route(/\/_ui\/.+\.js/u, async (route) => {
    await held;
    await route.fallback();
  });
  return {
    letGo: async () => {
      await expect(drawnBy(page, "the build")).toHaveCount(1);
      letGo();
      await isTaken(page);
      await isDrawing(page);
    },
  };
}
/** From now on, the HTML of this page is from another build, so its script writes the page itself. */
export async function comesFromAnother(
  page: Page,
  address: string,
  as: (html: string) => string = (html) => html,
): Promise<void> {
  // Of a page that comes from a test, the browser doesn't know that it's from this computer. So it would refuse the page
  // our own server, also what `openSilent` holds: that goes on its way as the test ends
  await page.context().grantPermissions(["local-network-access"]);
  await page.route(address, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/data-built="\w+"/u, 'data-built="older"');
    await route.fulfill({ response, body: as(html) });
  });
}
/**
 * What lives on a page, such as the tree at home, is another one with each picture. A picture that code draws has no image.
 * One that lets every press through can lie over the whole page: a patch over that would hide all the rest.
 */
const LIVES = '[data-picture="there"]:not(:has(img)):not([data-through])';
type Covers = "what lives" | "words, too";
/**
 * Lays a patch over whatever lives, and also over each word, each field's hint and each edge between two pixels. Or it takes
 * all of them away again.
 */
const cover = (page: Page, covers?: Covers): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- for a picture of all the rest
  page.evaluate(
    ([what, lives]) => {
      document.querySelector("#patches")?.remove();
      const root = document.querySelector("#page");
      if (what === undefined || root === null) return;
      const all = [...root.querySelectorAll(lives)].map((one) => one.getBoundingClientRect());
      if (what === "words, too") {
        for (const field of root.querySelectorAll("input")) {
          const { x, y, width, height } = field.getBoundingClientRect();
          all.push(new DOMRect(x + 4, y + 4, width - 8, height - 8));
        }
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
    },
    [covers, LIVES] as const,
  );

/** Waits until one sees the page's title, or the field that it's known by. Until then, some of it can be missing. */
export async function titleShows(page: Page, name: string): Promise<void> {
  const title = page.getByRole("heading", { name, exact: true });
  await expect(title.or(page.getByRole("textbox", { name, exact: true }))).toBeVisible();
}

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
  const all = async () => ({
    ...{ name: await page.title(), bars: await barsOf(page), places: await places(page) },
  });
  const pictures = [
    [`${called} before.png`, "what lives", 600],
    [`${called} without words.png`, "words, too", 40],
  ] as const;
  await titleShows(page, name);
  const before = await all();
  for (const [picture, covers] of pictures) {
    await cover(page, covers);
    await page.screenshot({ path: test.info().snapshotPath(picture) });
  }
  await cover(page);
  return async () => {
    await titleShows(page, name);
    expect(await all()).toEqual(before);
    for (const [picture, covers, maxDiffPixels] of pictures) {
      await cover(page, covers);
      await expect.soft(page).toHaveScreenshot(picture, { maxDiffPixels });
    }
    await cover(page);
  };
}
