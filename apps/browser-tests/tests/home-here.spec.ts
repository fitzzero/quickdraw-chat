// The home page of the quickdraw-ui app. It stands free: its own bar has what is in the menu of all other pages.

import type { Locator, Page } from "playwright/test";
import { standInARow } from "../board-steps.js";
import { holdScripts } from "../first-steps.js";
import { expect, test } from "../fixtures.js";
import { isThrough } from "../pages-steps.js";
import { main, openMine, topOf } from "../steps.js";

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
