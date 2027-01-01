// One tries a page that somebody has drawn: it fills the window, and works like an app.

import type { Page } from "playwright/test";
import { hasInTheMiddle, tryTheMiddle } from "../board-steps.js";
import { again } from "../steps.js";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has boards");

/** Three pages, and an arrow from the one in the middle. */
const PLANTS = [
  "add Done: screen, 390 x 844",
  'add Done.Well: title, "All of them have water"',
  "add Home: screen, 390 x 844",
  'add Home.Water: button, "Water them"',
  "add Help: screen, 390 x 844",
  "connect Home.Water -> Done",
].join("\n");

test("a press follows its arrow, others go on drawing, and the way back leads to the board", async ({
  open,
  rows,
  seeded,
  server,
}) => {
  const board = await rows.board("Plants", { user: "Moderate" });
  const agent = server.agentOf(seeded.adminId);
  await agent("board_change", { board, lines: PLANTS });
  const page = await open("user", `/board/${board}`);
  const water = page.getByRole("button", { name: "Water them" });
  const done = page.getByRole("heading", { name: "All of them have water" });
  const whole = page.getByRole("button", { name: "Whole board" });
  await hasInTheMiddle(page, "Home");
  await tryTheMiddle(page);
  await expect(whole).toBeHidden();
  await water.click();
  await expect(done).toBeVisible();
  await agent("board_change", { board, lines: 'add Done.Later: button, "Remind me tomorrow"' });
  await expect(page.getByRole("button", { name: "Remind me tomorrow" })).toBeVisible();
  const drawn = await agent("board_read", { board });
  // As with the button of a phone
  await page.goBack();
  await expect(whole).toBeVisible();
  await expect(done).toBeHidden();
  await expect(page).toHaveURL(addressOf(`/board/${board}`));
  expect(await agent("board_read", { board })).toBe(drawn);
});

/** Presses "Try" and then the page in the middle, until it's there. */
async function tryHome(page: Page): Promise<void> {
  const water = page.getByRole("button", { name: "Water them" });
  await again(async (patience) => {
    if (await water.isVisible()) return;
    await page.getByRole("button", { name: "Whole board" }).click({ timeout: patience });
    await tryTheMiddle(page);
    await expect(water).toBeVisible({ timeout: patience });
  });
}

test("whoever may only look tries it as well, also after a deploy", async ({
  open,
  rows,
  seeded,
  server,
}) => {
  const board = await rows.board("Plants", { user: "Read" });
  await server.agentOf(seeded.adminId)("board_change", { board, lines: PLANTS });
  const page = await open("user", `/board/${board}`);
  const isCode = /\/_ui\/chunks\//u;
  const have = new Set<string>();
  page.on("requestfinished", (request) => {
    if (isCode.test(request.url())) have.add(request.url());
  });
  await page.reload();
  await tryHome(page);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Only to look at")).toBeVisible();

  // All that took comes with the board, before anybody asks. A new version has other files
  const all = [...have];
  have.clear();
  await page.reload();
  await expect.poll(() => all.filter((file) => !have.has(file))).toEqual([]);
  await page.route(isCode, (route) => route.fulfill({ status: 404 }));
  await tryHome(page);
});
