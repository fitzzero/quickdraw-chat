// What people and agents say to each other at a board. How that looks, quickdraw-ui tests itself.

import { hasInTheMiddle, pressInBar, pressTheMiddle } from "../board-steps.js";
import { expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has boards");

test("a word reaches the agent at once, with the box that it's about", async ({
  boards,
  open,
  rows,
  seeded,
}) => {
  const board = await rows.board("Shop", { user: "Moderate" });
  const agent = boards.agentOf(seeded.adminId);
  await agent("board_wait", { board });
  const lines = "add Home: screen, 390 x 844\n  Plant: rest";
  await agent("board_change", { board, lines });
  const page = await open("user", `/board/${board}`);
  await hasInTheMiddle(page, "Plant");
  const wait = agent("board_wait", { board });
  await pressTheMiddle(page);
  await pressInBar(page, "Selected", "Say something");
  await page.keyboard.type("Make this green");
  await page.keyboard.press("Enter");
  expect(await wait).toMatch(
    /^@"Demo User" tells you in "Make this green", 1 = Home\.Plant: "Make this green"\nIt's your turn/u,
  );
  // it has heard that, and has nothing drawn yet
  await expect(page.getByText("Demo Admin's agent is thinking")).toBeVisible();
  await agent("board_say", { board, says: "Like [Plant] on the first page?" });
  await expect(page.getByText(/^Like .* on the first page\?$/u)).toBeVisible();
});

test("a word answers an agent's question, and is there again after a deploy", async ({
  boards,
  open,
  rows,
  seeded,
  server,
}) => {
  const board = await rows.board("Shop", { user: "Read" });
  const agent = boards.agentOf(seeded.adminId);
  await agent("board_wait", { board });
  await agent("board_change", { board, lines: "add Home: screen, 390 x 844\n  Plant: row" });
  // whoever may only look can answer as well
  const page = await open("user", `/board/${board}`);
  await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
  await agent("board_ask", { board, box: "Plant", question: "Water it every day?" });
  await page.getByText("Demo Admin's agent asks: Water it every day?").click();
  const wait = agent("board_wait", { board });
  await page.getByRole("textbox", { name: "Answer" }).click();
  await page.keyboard.type("Once a week");
  await page.keyboard.press("Enter");
  expect(await wait).toContain(
    '@"Demo User", who may only look, answers your question "Water it every day?" in "Water it every day?", 1 = Home.Plant: "Once a week"',
  );
  await server.stop();
  await server.start();
  const other = await open("admin", `/board/${board}`);
  await other.getByRole("button", { name: "Threads" }).click();
  await expect(other.getByText("Once a week")).toBeVisible();
});
