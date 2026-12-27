/** What people do at a board, by role and name. The drawing itself has neither. */

import type { Page } from "playwright/test";
import { expect } from "./fixtures.js";

/** Draws a new page, and gives it a name. */
export async function drawPage(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "New page" }).click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

/** Waits until this lies in the middle of the board: a press there selects it, and the bar says its name. */
export async function hasInTheMiddle(page: Page, name: string): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const said = page.getByRole("button", { name: `Name: ${name}` });
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Whole board" }).click({ timeout: 500 });
    await page.mouse.click(width / 2, height / 2);
    await expect(said).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.press("Escape");
}

/** Presses a button of the bar. On a phone, some of them are behind "More". */
export async function pressInBar(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More", exact: true });
  await expect(async () => {
    if (!(await button.isVisible())) await more.click({ timeout: 500 });
    await button.click({ timeout: 500 });
  }).toPass();
}
