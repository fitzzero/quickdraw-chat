// The home page of the quickdraw-ui app. It stands free: its own bar has what is in the menu of all other pages.

import type { Locator, Page } from "playwright/test";
import { standInARow } from "../board-steps.js";
import { paleIn, wordsOn } from "../contrast.js";
import { holdScripts, keeps } from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { GLASS } from "../look-steps.js";
import { goOnBy, isThrough, openSilent, stopTime } from "../pages-steps.js";
import { main, openMine, staysPut, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has this one");

const button = (page: Page, name: string): Locator => page.getByRole("button", { name });
const link = (page: Page, name: string): Locator => page.getByRole("link", { name, exact: true });

test.describe("the bar", () => {
  test("has all pages in one row, and what is about oneself at its end", async ({
    isMobile,
    open,
  }) => {
    const page = await open("user", "/");
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 640 });
      await standInARow(page, button(page, "Open menu"), button(page, "Standard app"));
      return;
    }
    await page.setViewportSize({ width: 900, height: 700 });
    const all = ["Home", "Chats", "Boards"].map((name) => link(page, name));
    await expect(button(page, "Demo User")).toBeVisible();
    await standInARow(page, ...all, button(page, "Demo User"), button(page, "Standard app"));
  });

  test("stays when one reads on, and the page goes on below it", async ({ open }) => {
    const page = await open(null, "/");
    const title = main(page).getByRole("heading", { name: "Everything wired, nothing hidden" });
    const standard = button(page, "Standard app");
    const [at, from] = [await topOf(standard), await topOf(title)];
    await page.mouse.move(200, 300);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => topOf(title)).toBe(from - 400);
    expect(await topOf(standard)).toBe(at);
  });

  test("opens what is about oneself below one's face, and Escape closes it", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "on a phone, it's in the menu");
    const page = await open("user", "/");
    const opened = await openMine(page, "Demo User");
    const face = button(page, "Demo User");
    await expect(opened).toBeVisible();
    const { x = 0, width = 0 } = (await opened.boundingBox()) ?? {};
    expect(await topOf(opened)).toBeGreaterThan(await topOf(face));
    expect(x + width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    await page.keyboard.press("Escape");
    await expect(opened).toBeHidden();
    await expect(face).toBeFocused();
  });
});

test("the first screen takes most of a high window, from the first picture on", async ({
  context,
  isMobile,
}) => {
  test.skip(isMobile, "no phone is that high");
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 1300 });
  const { letGo } = await holdScripts(page);
  await openSilent(page, "/");
  const next = main(page).getByRole("heading", { name: "Everything wired, nothing hidden" });
  await expect(next).toBeVisible();
  const at = await topOf(next);
  expect(at).toBeGreaterThan(0.76 * 1300);
  await staysPut(next, letGo);
  // It goes by the window that is there now
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect.poll(() => topOf(next)).toBe(at - 0.76 * 300);
  await page.setViewportSize({ width: 1280, height: 1300 });
  await expect.poll(() => topOf(next)).toBe(at);
});

test("all cards are equally wide, also those in a row that isn't full", async ({
  isMobile,
  open,
}) => {
  test.skip(isMobile, "a phone has them below each other");
  const page = await open("user", "/");
  const cards = main(page).getByRole("button").filter({ hasText: "View the code" });
  // One in a row, then two, and then three. The template's nine cards fill each row of three, and a new
  // app has fewer
  for (const [width, across] of [
    [500, 1],
    [700, 2],
    [900, 3],
    [1280, 3],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(async () => {
      const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()));
      const [widths, lefts] = [boxes.map((box) => box?.width), boxes.map((box) => box?.x)].map(
        (all) => new Set(all.map((one) => Math.round(one ?? 0))),
      );
      expect([widths?.size, lefts?.size]).toEqual([1, across]);
    }).toPass();
  }
});

test.describe("its first picture on a desk", () => {
  test.skip(({ isMobile }) => isMobile, "on a phone, the bar doesn't say who is here");

  test("has the way to the chats of whoever has been here, and stands still", async ({ open }) => {
    const page = await open("user", "/");
    // From now on, the device knows that they have some
    await expect(link(page, "Chats")).toBeVisible();
    const { letGo } = await holdScripts(page);
    await page.reload({ waitUntil: "commit" });
    const [me, signIn] = [button(page, "Demo User"), link(page, "Sign In")];
    await expect(link(page, "Chats")).toBeVisible();
    await isThrough(page);
    const before = await link(page, "Boards").boundingBox();
    // Nobody reads that they have to sign in before it's known
    expect(await signIn.isVisible()).toBe(false);
    await letGo();
    while (!(await me.isVisible())) expect(await signIn.isVisible()).toBe(false);
    expect(await link(page, "Boards").boundingBox()).toEqual(before);
  });

  test("has nothing of whoever has signed out", async ({ open }) => {
    const page = await open("user", "/");
    await openMine(page, "Demo User");
    await button(page, "Sign Out").click();
    await expect(link(page, "Sign In")).toBeVisible();
    await holdScripts(page);
    await page.reload({ waitUntil: "commit" });
    await expect(link(page, "Boards")).toBeVisible();
    await isThrough(page);
    await expect(link(page, "Chats")).toBeHidden();
  });
});

test.describe("the light that goes with the mouse", () => {
  test.skip(({ isMobile }) => isMobile, "a phone has none");

  /** Right below the bar, where the page is brightest, and nothing else stands. */
  const [X, Y] = [200, 110];
  const AREA = [X - 12, Y - 12, X + 12, Y + 12] as const;
  const shotOf = async (page: Page): Promise<string> => {
    const [x, y, right, bottom] = AREA;
    const clip = { x, y, width: right - x, height: bottom - y };
    return (await page.screenshot({ clip })).toString("base64");
  };
  /** What stands on the page itself, and on no button and no card. */
  const isOnPage = (says: string): boolean =>
    /^(?:quickdraw|The realtime|Typed realtime services, access|What you get|Everything wired)/u.test(
      says,
    );

  for (const look of ["quickdraw", "day", "office", "book", "bones"] as const) {
    const has = GLASS.has(look);
    test(`${has ? "is there, and one can read all words in it," : "isn't there"} in ${look}`, async ({
      look: own,
      open,
    }) => {
      test.skip(GLASS.has(own) !== has, "the other project has it");
      const page = await open(null, "/nowhere");
      await page.clock.install();
      await keeps(page, { look });
      const { letGo } = await holdScripts(page);
      await page.goto(addressOf("/"), { waitUntil: "commit" });
      await isThrough(page);
      const words = await wordsOn(page, isOnPage);
      await letGo();
      await stopTime(page);
      const before = await shotOf(page);
      await page.mouse.move(X, Y);
      await goOnBy(page, 3);
      expect((await shotOf(page)) === before, "nothing is different there").toBe(!has);
      expect(await paleIn(page, words, AREA)).toEqual([]);
      // It goes along
      await page.mouse.move(X, Y + 300);
      await goOnBy(page, 3);
      expect((await shotOf(page)) === before, "it's as before").toBe(true);
    });
  }
});
