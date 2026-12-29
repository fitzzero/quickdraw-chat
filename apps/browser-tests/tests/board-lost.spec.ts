// What gets lost between a page and the server, such as during a deploy. Nobody has to do anything about it.

import { once } from "node:events";
import { createServer } from "node:http";
import type { Route } from "playwright/test";
import { webUrl } from "../apps.js";
import { drawPage, hasInTheMiddle } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { isOfWebServer } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has boards");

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

test("a page says why the server has no room for its board, and opens it by itself", async ({
  api,
  open,
  rows,
}) => {
  const [first, second] = [
    await rows.board("Shop", { user: "Moderate" }),
    await rows.board("Garden", { user: "Moderate" }),
  ];
  // as much as one empty board takes, and not two
  await api.giveBoards(300_000);
  try {
    const [one, other] = [await open("admin", "/board"), await open("user", "/board")];
    await one.goto(addressOf(`/board/${first}`));
    await expect(one.getByRole("heading", { name: "Shop" })).toBeVisible();
    await other.goto(addressOf(`/board/${second}`));
    await expect(other.getByText("So many boards are open right now")).toBeVisible();
    await expect(other.getByText("This page tries again by itself.")).toBeVisible();
    await one.close();
    await expect(other.getByRole("heading", { name: "Garden" })).toBeVisible({ timeout: 15_000 });
    await expect(other.getByText("So many boards are open right now")).toBeHidden();
  } finally {
    await api.giveBoards();
  }
});

test("a stroke of somebody else that got lost is there after the next one", async ({
  api,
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
  await page.goto(addressOf(`/board/${board}`));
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

test("a page that lacks only what its scripts share loads again by itself", async ({ open }) => {
  const page = await open(null, "/");
  const server = { isWhole: false };
  await page.route(/\/_ui\/chunks\//u, (route) =>
    server.isWhole ? route.continue() : badGateway(route),
  );
  await page.goto(addressOf("/board"));
  await expect(page.getByText("Connecting…")).toBeVisible();
  server.isWhole = true;
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

const gone = (route: Route): Promise<void> => route.abort("connectionrefused");
for (const [path, how, refuse, there] of [
  ["/nowhere", "answers with 502", badGateway, { name: "Go Home" }],
  ["/board/any", "can't be reached", gone, { name: "Sign in" }],
] as const) {
  test(`while the web server ${how}, a page keeps what it has`, async ({ open }) => {
    const page = await open(null, "/");
    const address = addressOf(path);
    /** The server goes away once the page has come from it. */
    const server = { isBack: false, wasAsked: [] as number[] };
    await page.route(isOfWebServer, (route) => {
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
    await expect(page.getByRole("button", there).or(page.getByRole("link", there))).toBeVisible();
  });
}

test("a file that the browser remembers as missing is asked for again", async ({ open }) => {
  // A server in front of the web app's, because `page.route` would switch off the browser's cache
  const files = { areKnown: false };
  const front = createServer((request, response) => {
    const { url = "" } = request;
    if (!files.areKnown && url.includes("/chunks/")) {
      response.writeHead(404, { "cache-control": "max-age=120" }).end();
      return;
    }
    void fetch(webUrl() + url).then(async (answer) => {
      const type = answer.headers.get("content-type") ?? "";
      response.writeHead(answer.status, { "content-type": type });
      response.end(Buffer.from(await answer.arrayBuffer()));
    });
  }).listen(0);
  await once(front, "listening");
  const at = front.address();
  const port = at === null || typeof at === "string" ? 0 : at.port;
  const page = await open(null, "/");
  await page.goto(`http://localhost:${port}/board`);
  await expect(page.getByText("Connecting…")).toBeVisible();
  files.areKnown = true;
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.goto("about:blank");
  front.close();
});

test("a server that takes a connection and says nothing is asked again soon", async ({ open }) => {
  const page = await open(null, "/");
  const tries: number[] = [];
  await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
    tries.push(Date.now());
    if (tries.length > 1) socket.connectToServer();
  });
  await page.goto(addressOf("/board"));
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible({ timeout: 13_000 });
  expect(tries).toHaveLength(2);
});
