// What gets lost between a page and the server, such as during a deploy. Nobody has to do anything about it.

import type { Route } from "playwright/test";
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

const badGateway = (route: Route): Promise<void> =>
  route.fulfill({ status: 502, body: "Bad gateway" });

test("a page that lacks only what its scripts share loads again by itself", async ({
  app,
  open,
}) => {
  const page = await open(null, "/");
  const server = { isWhole: false };
  await page.route(/\/experimental\/chunks\//u, (route) =>
    server.isWhole ? route.continue() : badGateway(route),
  );
  await page.goto(addressOf(app, "/board"));
  await expect(page.getByText("Connecting…")).toBeVisible();
  server.isWhole = true;
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

for (const [path, how, refuse] of [
  ["/", "answers with 502", badGateway],
  ["/board/any", "can't be reached", (route: Route) => route.abort("connectionrefused")],
] as const) {
  test(`while the web server ${how}, a page keeps what it has`, async ({ app, open }) => {
    const page = await open(null, "/");
    const address = addressOf(app, path);
    /** The server goes away once the page has come from it. */
    const server = { isBack: false, wasAsked: [] as number[] };
    await page.route(/\/experimental/u, (route) => {
      const isPage = route.request().url() === address;
      if (isPage) server.wasAsked.push(Date.now());
      const isFirst = isPage && server.wasAsked.length === 1;
      return isFirst || server.isBack ? route.continue() : refuse(route);
    });
    await page.goto(address);
    await expect.poll(() => server.wasAsked.length, { timeout: 10_000 }).toBeGreaterThan(2);
    await expect(page.getByText("Connecting…")).toBeVisible();
    // The page lacks its style and its script, and asks only once each time
    const [, first = 0, second = 0] = server.wasAsked;
    expect(second - first).toBeGreaterThan(1900);
    server.isBack = true;
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });
}

test("a server that takes a connection and says nothing is asked again soon", async ({
  app,
  open,
}) => {
  const page = await open(null, "/");
  const tries: number[] = [];
  await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
    tries.push(Date.now());
    if (tries.length > 1) socket.connectToServer();
  });
  await page.goto(addressOf(app, "/board"));
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible({ timeout: 13_000 });
  expect(tries).toHaveLength(2);
});
