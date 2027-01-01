// The server has no room for more, because many boards are open. Whoever has to wait for that reads it, and
// then it goes on by itself.

import type { Page } from "playwright/test";
import { drawFromTo, drawPage, hasInTheMiddle, pageTool, selected } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { leave } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has boards");

const isThere = (page: Page, title: string): Promise<void> =>
  expect(page.getByRole("heading", { name: title })).toBeVisible();

test("a page waits for room for its board, until somebody else has closed one", async ({
  open,
  rows,
  server,
}) => {
  await server.giveRoomFor(1);
  const [shop, plants] = [
    await rows.board("Shop", {}),
    await rows.board("Plants", { user: "Moderate" }),
  ];
  const first = await open("admin", `/board/${shop}`);
  await isThere(first, "Shop");
  const other = await open("user", `/board/${plants}`);
  const noRoom = "The server has no room for another open board right now.";
  await expect(other.getByText(noRoom)).toBeVisible();
  await expect(pageTool(other)).toHaveCount(0);
  // Whoever goes on to another page has closed their board,
  await first.getByRole("link", { name: "Boards" }).click();
  await isThere(other, "Plants");
  await expect(other.getByText(noRoom)).toBeHidden();
  await drawPage(other, "Home");
  // and so has whoever closes the tab
  await first.goto(addressOf(`/board/${shop}`));
  await expect(first.getByText(noRoom)).toBeVisible();
  await other.close();
  await isThere(first, "Shop");
  await leave(first);
  await hasInTheMiddle(await open("user", `/board/${plants}`), "Home");
});

test("what somebody draws while there's no room stays on the page, and goes out by itself", async ({
  hasTouch,
  open,
  rows,
  seeded,
  server,
}) => {
  await server.giveRoomFor(4);
  const board = await rows.board("Shop", { user: "Moderate" });
  await server.talked(board, seeded.adminId, 9);
  const page = await open("admin", `/board/${board}`);
  await isThere(page, "Shop");
  // Then only a quarter is left, and that's for whoever has less
  const other = await open(
    "moderator",
    `/board/${await rows.board("Cars", { moderator: "Read" })}`,
  );
  await isThere(other, "Cars");
  const visitor = await open("user", `/board/${await rows.board("Plants", { user: "Read" })}`);
  await isThere(visitor, "Plants");
  const noRoom = page.getByRole("status").filter({ hasText: "The server has no room for more" });
  await expect(noRoom).toBeHidden();
  await drawPage(page, "Home");
  await expect(noRoom).toBeVisible();
  // The board is still there meanwhile, also below those words
  await drawFromTo(page, "Box", {
    hand: hasTouch ? "finger" : "mouse",
    ...{ from: [0.42, 0.42], to: [0.58, 0.55] },
  });
  await expect(selected(page, "Box")).toBeVisible();

  await other.getByRole("link", { name: "Boards" }).click();
  await expect(noRoom).toBeHidden();
  await visitor.goto(addressOf(`/board/${board}`));
  await hasInTheMiddle(visitor, "Box");
});
