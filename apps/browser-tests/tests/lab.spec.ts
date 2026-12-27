import { globSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright/test";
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
  const name = (words: string) => page.getByRole("button", { name: `Name: ${words}` });
  const tools = page.getByRole("toolbar", { name: "Tools" });
  // a page fills most of the window from then on, and the box is in it
  await tools.getByRole("button", { name: "Page", exact: true }).click();
  await pull(page, hasTouch, [0.3, 0.25], [0.6, 0.65]);
  await page.keyboard.type("Home");
  await page.keyboard.press("Enter");
  await expect(name("Home")).toBeVisible();
  await tools.getByRole("button", { name: "Box", exact: true }).click();
  await pull(page, hasTouch, [0.35, 0.4], [0.65, 0.6]);
  await expect(name("Box")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(name("Box")).toBeHidden();
});
