import { globSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright/test";
import { openEditor, selected } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";

/** The lab's pages, as the build made them: "/lab", "/lab/box" and whatever comes next. */
const BUILT = path.join(import.meta.dirname, "../../web/public/experimental");
const PAGES = globSync("lab/**/index.html", { cwd: BUILT }).map((file) => `/${path.dirname(file)}`);

// quickdraw-ui's own pages. Each newer version of it has to pass here
test("the lab shows its drawings, and each of its pages leads back to the app", async ({
  app,
  open,
}) => {
  test.skip(app.name !== "experimental", "only the experimental app has the lab");
  const page = await open(null, "/lab");
  const drawings = page.getByRole("navigation", { name: "All pages" }).getByRole("button");
  await expect(drawings).not.toHaveCount(0);
  for (const each of PAGES) {
    await page.goto(addressOf(app, each));
    await page.getByRole("link", { name: "Back to the app" }).click();
    await expect(page).toHaveURL(addressOf(app, "/"));
  }
});

/** The way back to the app lies over none of these. */
async function isClear(page: Page, ...all: readonly Locator[]): Promise<void> {
  const back = await page.getByRole("link", { name: "Back to the app" }).boundingBox();
  if (back === null) throw new Error("There's no way back.");
  for (const one of all) {
    const { x, y, width, height } = (await one.boundingBox()) ?? { ...back, width: 0, height: 0 };
    const isBeside = x >= back.x + back.width || x + width <= back.x;
    expect(isBeside || y >= back.y + back.height || y + height <= back.y).toBe(true);
  }
}

test("the start page leads to one page that wears three looks", async ({ app, open }) => {
  test.skip(app.name !== "experimental", "only the experimental app has the lab");
  const page = await open(null, "/");
  await page.getByRole("link", { name: "One page in three looks" }).click();
  await expect(page.getByRole("heading", { name: "Your chats" })).toBeVisible();
  const looks = page.getByRole("navigation", { name: "The look of this page" });
  await expect(looks.getByRole("button")).toHaveCount(3);
  for (const look of await looks.getByRole("button").all()) {
    await look.click();
    await expect(look).toHaveAttribute("aria-pressed", "true");
    await expect(looks.getByRole("button", { pressed: true })).toHaveCount(1);
  }
  const others = page.getByRole("link").filter({ hasText: /./u });
  await isClear(page, ...(await page.getByRole("button").all()), ...(await others.all()));
  // the address says it, so the page has the same look again
  await page.reload();
  await expect(looks.getByRole("button", { pressed: true })).toHaveText("Quickdraw");
});

/** Pulls something from one place to another, both as parts of the window, with a finger on a phone. */
async function pull(page: Page, hasTouch: boolean, from: Place, to: Place): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const way = Array.from({ length: 11 }, (_, k) => ({
    x: width * (from[0] + ((to[0] - from[0]) * k) / 10),
    y: height * (from[1] + ((to[1] - from[1]) * k) / 10),
  }));
  if (hasTouch) {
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
type Place = readonly [x: number, y: number];

test("the lab has a board, on which one draws with the mouse or a finger", async ({
  app,
  hasTouch,
  open,
}) => {
  test.skip(app.name !== "experimental", "only the experimental app has the lab");
  const page = await open(null, "/lab/board");
  await expect(page.getByText("Choose the page, and pull one here.")).toBeVisible();
  const tools = page.getByRole("toolbar", { name: "Tools" });
  // a page fills most of the window from then on, and the box is in it
  await tools.getByRole("button", { name: "Page", exact: true }).click();
  await pull(page, hasTouch, [0.3, 0.25], [0.6, 0.65]);
  await page.keyboard.type("Home");
  await page.keyboard.press("Enter");
  await expect(selected(page, "Home")).toBeVisible();
  const editor = await openEditor(page);
  await isClear(page, editor, tools);
  await editor.getByRole("button", { name: "Close" }).click();
  await tools.getByRole("button", { name: "Box", exact: true }).click();
  await pull(page, hasTouch, [0.35, 0.4], [0.65, 0.6]);
  await expect(selected(page, "Box")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(selected(page, "Box")).toBeHidden();
});
