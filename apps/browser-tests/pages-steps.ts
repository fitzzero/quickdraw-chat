/** What the tests of the experimental app's pages have in common: how things look, and their code. */

import type { Locator, Page } from "playwright/test";
import { expect } from "./fixtures.js";

/** Opens what is about oneself. On a phone, that's behind the menu. */
export async function openMine(page: Page, name: string): Promise<void> {
  const mine = page.getByRole("button", { name });
  const opener = page.getByRole("button", { name: "Open menu" });
  await expect(mine.or(opener)).toBeVisible();
  if (await opener.isVisible()) await opener.click();
  await mine.click();
}

/** A picture of it, once nothing moves in there any more. */
export async function pictureOf(what: Locator): Promise<string> {
  let picture = "";
  await expect(async () => {
    const before = picture;
    picture = (await what.screenshot()).toString("base64");
    expect(picture === before, "it stands still").toBe(true);
  }).toPass();
  return picture;
}

// ── quickdraw-game:start ──
/** Holds the code of pages and looks that somebody asks for from now on. */
export async function holdCode(page: Page): Promise<{
  /** Something is on its way by now. */
  readonly isAsked: () => Promise<void>;
  /** Whatever is asked for after this comes at once. */
  readonly letPass: () => void;
  /** And so does what was held. */
  readonly letGo: () => void;
}> {
  const line = { isSlow: true, held: [] as (() => void)[] };
  await page.route(/\/experimental\/chunks\//u, async (route) => {
    const wait = (go: () => void): void => void line.held.push(go);
    if (line.isSlow) await new Promise<void>(wait);
    await route.continue();
  });
  return {
    isAsked: () => expect.poll(() => line.held.length).toBeGreaterThan(0),
    letPass: () => {
      line.isSlow = false;
    },
    letGo: () => {
      line.isSlow = false;
      for (const go of line.held) go();
    },
  };
}
// ── quickdraw-game:end ──
