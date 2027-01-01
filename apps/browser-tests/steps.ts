/**
 * What people do on more than one page, by role and name. On a phone the menu
 * and what stands beside a page lie in drawers; on a desk they are always there.
 */

import type { Locator, Page } from "playwright/test";
import { expect } from "./fixtures.js";

/** A page of the app without its menu and bar, which repeat some of its names. */
export function main(page: Page): Locator {
  return page.getByRole("main");
}

/**
 * Does something again until it goes well, and waits longer each time: a limit that's always the same
 * is too short every time on a computer that is slow enough. What it does has to look first whether
 * it's done already, because what came late can lie over the button that it would press.
 */
export async function again(attempt: (patience: number) => Promise<void>): Promise<void> {
  let patience = 0;
  await expect(async () => {
    patience += 500;
    await attempt(patience);
  }).toPass();
}

/**
 * Opens a drawer on a phone, until `inside` shows. It is pressed again when
 * nothing happens: the button is there before the script that answers it.
 */
async function openDrawer(page: Page, button: string, inside: Locator): Promise<void> {
  const opener = page.getByRole("button", { name: button });
  await again(async (patience) => {
    if (await inside.isVisible()) return;
    // a desk has no such button: what is missing there is `inside`, and the test says so
    if (await opener.isVisible()) await opener.click({ timeout: patience });
    await expect(inside).toBeVisible({ timeout: 2 * patience });
  });
}

/** Follows a link of the menu. */
export async function menu(page: Page, name: string): Promise<void> {
  const link = page.getByRole("link", { name, exact: true });
  await openDrawer(page, "Open menu", link);
  await link.click();
}

/** Opens the menu behind one's own name. Answers with what has opened, which looks different in every app. */
async function openMine(page: Page, name: string): Promise<Locator> {
  const mine = page.getByRole("button", { name });
  await openDrawer(page, "Open menu", mine);
  // Where the button doesn't say which one it opens, that's the only menu there
  const id = await mine.getAttribute("aria-controls");
  await mine.click();
  // oxlint-disable-next-line project/by-role-and-name -- by what the button tells a screen reader
  return id === null ? page.getByRole("menu") : page.locator(`[id="${id}"]`);
}
// ── quickdraw-experimental:start ──
export { openMine };
// ── quickdraw-experimental:end ──

/**
 * Waits until what has opened has its full size. A press on a link that still grows can begin on that
 * link and end beside it, and then the browser follows none.
 */
async function grown(opened: Locator): Promise<void> {
  // oxlint-disable-next-line project/by-role-and-name -- no role tells that something still grows, and this asks in both apps alike
  await opened.evaluate(async (element) => {
    const moving = document.getAnimations().filter(({ effect }) => {
      const target = effect instanceof KeyframeEffect ? effect.target : null;
      return target?.contains(element) === true;
    });
    // one that is cut short is over, too
    await Promise.allSettled(moving.map((one) => one.finished));
  });
}

/** Opens the menu behind one's own name, and chooses from it. */
export async function userMenu(page: Page, name: string, choice: string): Promise<void> {
  const opened = await openMine(page, name);
  // What stands in there is a menu's own in one app, and a link or a button in the other
  const [item, link, button] = (["menuitem", "link", "button"] as const).map((role) =>
    opened.getByRole(role, { name: choice, exact: true }),
  );
  const chosen = item.or(link).or(button);
  await expect(chosen).toHaveCount(1);
  await grown(opened);
  await chosen.click();
}

/** Shows what stands beside a page: a chat's members, say. `something` of it is what the test needs. */
export async function details(page: Page, something: Locator): Promise<void> {
  await openDrawer(page, "Details", something);
}

/** Writes a message and sends it. */
export async function say(page: Page, text: string): Promise<void> {
  await page.getByRole("textbox", { name: "Message" }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

/** Presses Tab until `target` has the keyboard. */
export async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0], timeout: 20_000 });
}

/** How far down the screen it stands, in pixels. */
export async function topOf(what: Locator): Promise<number> {
  const box = await what.boundingBox();
  if (box === null) throw new Error("it isn't shown");
  return box.y;
}

/** What `change` does leaves `what` where it is on the screen, to the pixel. */
export async function staysPut(what: Locator, change: () => Promise<void>): Promise<void> {
  const before = await topOf(what);
  await change();
  // longer than a smooth scroll takes: what would go away has gone
  const until = Date.now() + 700;
  while (Date.now() < until) {
    expect(Math.abs((await topOf(what)) - before), "pixels it moved by").toBeLessThan(1);
  }
}
