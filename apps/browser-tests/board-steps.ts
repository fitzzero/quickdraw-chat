/** What people do at a board, by role and name. The drawing itself has neither. */

import type { Locator, Page } from "playwright/test";
import { expect } from "./fixtures.js";

/** One of the bars of a board: its tools, what is about the whole board, or about the selected box. */
const barOf = (page: Page, name: "Tools" | "Board" | "Selected"): Locator =>
  page.getByRole("toolbar", { name });
/** The tool that draws a page. Whoever may only look has none. */
export const pageTool = (page: Page): Locator =>
  barOf(page, "Tools").getByRole("button", { name: "Page", exact: true });

/** Presses into the middle of the board. */
export async function pressTheMiddle(page: Page): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(width / 2, height / 2);
}

/** Draws a page in the middle of an empty board, and gives it a name. */
export async function drawPage(page: Page, name: string): Promise<void> {
  await pageTool(page).click();
  await pressTheMiddle(page);
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

/** Waits until this lies in the middle of the board: a press there selects it, and its bar says its name. */
export async function hasInTheMiddle(page: Page, name: string): Promise<void> {
  const said = page.getByRole("button", { name: `Name: ${name}` });
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Whole board" }).click({ timeout: 500 });
    await pressTheMiddle(page);
    await expect(said).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.press("Escape");
}

/** From left to right, these stand beside each other in the window, and none of them lies over another one. */
export async function standInARow(page: Page, ...all: readonly Locator[]): Promise<void> {
  const { width = 0 } = page.viewportSize() ?? {};
  await expect(async () => {
    const boxes = await Promise.all(all.map((one) => one.boundingBox()));
    const edges = boxes.flatMap((box) => [box?.x ?? Number.NaN, (box?.x ?? 0) + (box?.width ?? 0)]);
    expect([0, ...edges, width]).toEqual([0, ...edges, width].sort((one, other) => one - other));
  }).toPass();
}

/** Presses something that is about the board or the selected box. Some of it is behind the last button of the bar. */
export async function pressInBar(
  page: Page,
  bar: "Board" | "Selected",
  name: string,
): Promise<void> {
  const button = barOf(page, bar).getByRole("button", { name, exact: true });
  const more = barOf(page, bar).getByRole("button", { name: bar === "Board" ? "Menu" : "More" });
  await expect(async () => {
    if (!(await button.isVisible())) await more.click({ timeout: 500 });
    await button.click({ timeout: 500 });
  }).toPass();
}
