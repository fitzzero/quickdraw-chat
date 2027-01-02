/** How somebody chooses another look in the quickdraw-ui app, and what comes of that. */

import type { Locator, Page } from "playwright/test";
import { LOOKS, type LookName } from "../web-experimental/src/looks/names.js";
import { addressOf, expect } from "./fixtures.js";
import { again } from "./steps.js";

export const nameOf = (look: LookName): string => LOOKS[look].name;
/** This app has two projects for each screen, and each of them takes some of the looks (playwright.config.ts). */
export const GLASS: ReadonlySet<LookName | "usual"> = new Set(["quickdraw", "day"] as const);
/**
 * One of the looks to choose. On the home page they stand at the lower edge, and elsewhere in the menu: on a desk
 * behind the button with the name of the one that is on.
 */
export async function choiceOf(page: Page, look: LookName): Promise<Locator> {
  const choice = page.getByRole("button", { name: nameOf(look), exact: true });
  const opener = page.getByRole("button", { name: /^(?:Look: .+|Open menu)$/u });
  await again(async (patience) => {
    if (!(await choice.isVisible())) await opener.click({ timeout: patience });
    await expect(choice).toBeVisible({ timeout: patience });
  });
  return choice;
}
export async function choose(page: Page, look: LookName): Promise<void> {
  await (await choiceOf(page, look)).click();
  const name = nameOf(look);
  await expect(page.getByRole("button", { name, exact: true, pressed: true })).toBeVisible();
}

/** The file of this look has come, and the page begins to put it on. */
export const isComing = (page: Page, look: LookName): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- only the browser reads it
  expect(page.locator("html")).toHaveAttribute("data-wears", look);
/** So long the wave takes, in milliseconds. */
const WAVE = 900;
/** The page has all of this look on, and nothing is on its way any more. */
export async function hasArrived(page: Page, look: LookName): Promise<void> {
  await isComing(page, look);
  // oxlint-disable-next-line project/by-role-and-name -- the page's own clock, by the pictures that it draws
  await page.evaluate(async (wave) => {
    const picture = (): Promise<number> => new Promise(requestAnimationFrame);
    // It begins with the first picture that knows of it
    await picture();
    const end = (await picture()) + wave;
    while ((await picture()) < end);
  }, WAVE);
}

/** What the HTML asks for at once for whoever wears a look (scripts/looks.ts in the app). */
export async function filesOfLooks(page: Page): Promise<(look: LookName) => string[]> {
  const html = await (await page.request.get(addressOf("/chats"))).text();
  return (look) => {
    const [, list = ""] = new RegExp(`\\b${look}"?:\\[([^\\]]*)`, "u").exec(html) ?? [];
    const files = [...list.matchAll(/"([^"]+)"/gu)].map(([, file = ""]) => file);
    expect(files, `the files of ${look}`).not.toEqual([]);
    return files;
  };
}
