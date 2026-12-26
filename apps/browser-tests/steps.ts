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
 * Opens a drawer on a phone, until `inside` shows. It is pressed again when
 * nothing happens: the button is there before the script that answers it.
 */
async function openDrawer(page: Page, button: string, inside: Locator): Promise<void> {
  const opener = page.getByRole("button", { name: button });
  await expect(async () => {
    if (await inside.isVisible()) return;
    // a desk has no such button: what is missing there is `inside`, and the test says so
    if (await opener.isVisible()) await opener.click({ timeout: 500 });
    await expect(inside).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** Follows a link of the menu. */
export async function menu(page: Page, name: string): Promise<void> {
  const link = page.getByRole("link", { name, exact: true });
  await openDrawer(page, "Open menu", link);
  await link.click();
}

/** Opens the menu behind one's own name, and chooses from it. */
export async function userMenu(page: Page, name: string, choice: string): Promise<void> {
  const mine = page.getByRole("button", { name });
  await openDrawer(page, "Open menu", mine);
  await mine.click();
  await page.getByRole("menuitem", { name: choice }).click();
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
  }).toPass({ intervals: [0], timeout: 10_000 });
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
