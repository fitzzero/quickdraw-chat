/** What people do at a board, by role and name. The drawing itself has neither. */

import type { Locator, Page } from "playwright/test";
import { expect } from "./fixtures.js";
import { again } from "./steps.js";

/** One of the bars of a board: its tools, what is about the whole board, or about the selected box. */
const barOf = (page: Page, name: "Tools" | "Board" | "Selected"): Locator =>
  page.getByRole("toolbar", { name });
/** Something that one draws with. */
const toolOf = (page: Page, name: string): Locator =>
  barOf(page, "Tools").getByRole("button", { name, exact: true });
/** Everything about the selected box. In a wide window this is there instead of its bar. */
const editorOf = (page: Page): Locator => page.getByRole("form", { name: /^Everything about /u });
/** What says that this is selected: the editor, or the bar, which has the words of a button and the name of the rest. */
export const selected = (page: Page, name: string): Locator =>
  page
    .getByRole("form", { name: `Everything about ${name}`, exact: true })
    .or(page.getByRole("button", { name: new RegExp(`^(?:Name|Words): ${name}$`, "u") }));
/** The tool that draws a page. Whoever may only look has none. */
export const pageTool = (page: Page): Locator => toolOf(page, "Page");

/** Presses into the middle of the board. */
export async function pressTheMiddle(page: Page): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(width / 2, height / 2);
}

/**
 * Lets go of what is selected, and presses the left face of the die in the lower right corner, to
 * look at the board from there. One more press, and it's from the front again. The die has no name:
 * with a keyboard, that's `2` and `1`.
 */
export async function pressTheDie(page: Page): Promise<void> {
  // First the box, then the page around it. On a phone, the die stands higher until then
  for (const _ of ["box", "page"]) await page.keyboard.press("Escape");
  await expect(barOf(page, "Selected")).toBeHidden();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const [right, low] = width < 640 ? [42, 94] : [82, 104];
  await page.mouse.click(width - right, height - low);
}

/** Draws a page in the middle of an empty board, and gives it a name. */
export async function drawPage(page: Page, name: string): Promise<void> {
  await pageTool(page).click();
  await pressTheMiddle(page);
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

interface Pull {
  readonly hand: "mouse" | "finger";
  /** Both as parts of the window. */
  readonly from: readonly [x: number, y: number];
  readonly to: readonly [x: number, y: number];
}
/** Draws something from one corner to the other one. */
export async function drawFromTo(
  page: Page,
  tool: "Page" | "Box",
  { hand, from, to }: Pull,
): Promise<void> {
  await toolOf(page, tool).click();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const way = Array.from({ length: 11 }, (_, k) => ({
    x: width * (from[0] + ((to[0] - from[0]) * k) / 10),
    y: height * (from[1] + ((to[1] - from[1]) * k) / 10),
  }));
  if (hand === "finger") {
    const finger = await page.context().newCDPSession(page);
    for (const [k, point] of way.entries()) {
      const type = k === 0 ? "touchStart" : "touchMove";
      await finger.send("Input.dispatchTouchEvent", { type, touchPoints: [point] });
    }
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  for (const [k, { x, y }] of way.entries()) {
    await page.mouse.move(x, y);
    if (k === 0) await page.mouse.down();
  }
  await page.mouse.up();
}

/** Tries the page in the middle of the board. */
export async function tryTheMiddle(page: Page): Promise<void> {
  await toolOf(page, "Try").click();
  await pressTheMiddle(page);
}

/** Waits until this lies in the middle of the board: a press there selects it. */
export async function hasInTheMiddle(page: Page, name: string): Promise<void> {
  await again(async (patience) => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Whole board" }).click({ timeout: patience });
    await pressTheMiddle(page);
    await expect(selected(page, name)).toBeVisible({ timeout: patience });
  });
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

/** Opens the editor for what is selected, where it isn't open by itself. */
export async function openEditor(page: Page): Promise<Locator> {
  const editor = editorOf(page);
  const opens = barOf(page, "Selected").getByRole("button", { name: "Everything about it" });
  await expect(editor.or(opens)).toBeVisible();
  if (await opens.isVisible()) await opens.click();
  await expect(editor).toBeVisible();
  return editor;
}

/** Presses something that is about the board or the selected box. Some of it is behind the last button of the bar. */
export async function pressInBar(
  page: Page,
  bar: "Board" | "Selected",
  name: string,
): Promise<void> {
  const place = bar === "Board" ? barOf(page, bar) : barOf(page, bar).or(editorOf(page));
  const button = place.getByRole("button", { name, exact: true });
  const more = place.getByRole("button", { name: bar === "Board" ? "Menu" : "More" });
  await again(async (patience) => {
    if (!(await button.isVisible())) await more.click({ timeout: patience });
    await expect(button).toBeVisible({ timeout: patience });
  });
  // Only once: after a press that took long, the button may be gone
  await button.click();
}
