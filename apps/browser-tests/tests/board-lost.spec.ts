// What gets lost between a board and the server. Nobody there has to notice it, or do anything about it.

import { drawPage, hasInTheMiddle } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has boards");

test("what somebody draws without a connection isn't lost", async ({ api, demo, open, rows }) => {
  const board = await rows.board("Shop", { user: "Moderate" });
  const [one, other] = [
    await open("admin", `/board/${board}`),
    await open("user", `/board/${board}`),
  ];
  await expect(one.getByRole("heading", { name: "Shop" })).toBeVisible();
  await one.context().setOffline(true);
  await drawPage(one, "Home");
  await one.context().setOffline(false);
  await hasInTheMiddle(other, "Home");
  const read = await api.agentOf(demo.adminId)("board_read", { board });
  expect(read.match(/^Home: screen/gmu)).toHaveLength(1);
});

test("a stroke of somebody else that got lost is there after the next one", async ({
  api,
  app,
  demo,
  open,
  rows,
}) => {
  const board = await rows.board("Shop", { user: "Moderate" });
  const page = await open("user", "/board");
  const next = { isLost: false };
  await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      const isStroke = String(message).includes('"boardService","strokes"');
      if (isStroke && next.isLost) next.isLost = false;
      else socket.send(message);
    });
  });
  await page.goto(addressOf(app, `/board/${board}`));
  await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
  const agent = api.agentOf(demo.adminId);
  const draws = (lines: string) => agent("board_change", { board, lines });
  await draws("add Home: screen, 390 x 844");
  await hasInTheMiddle(page, "Home");
  next.isLost = true;
  await draws("add Home.List: rest");
  await expect.poll(() => next.isLost).toBe(false);
  await draws("add Home.Foot: 40 high");
  await hasInTheMiddle(page, "List");
  await expect(page.getByText("No connection")).toHaveCount(0);
});
