// Which code runs on the pages of the quickdraw-ui app: ours, and nothing else. Each page tells the browser what is
// ours (apps/web-experimental/scripts/policy.ts). When that refuses something of our own, every test that opens the
// page says so (`hearRefusals` in fixtures.ts). Here are all pages, what others put into them, and what people write.

import type { Page } from "playwright/test";
import { DOCUMENTS, PAGES } from "../../web-experimental/src/ours.js";
import { API_URL } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { isTaken } from "../pages-steps.js";
import { openMine } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does this");

/** Code that isn't ours says its name, once it runs. */
async function strangersOn(page: Page): Promise<readonly string[]> {
  const all: string[] = [];
  await page.exposeBinding("stranger", (_, name: string) => {
    all.push(name);
  });
  return all;
}

type IsThere = (page: Page) => Promise<void>;
const titled =
  (name: string): IsThere =>
  (page) =>
    expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
/** What is there once the script of a page has begun. */
const RUNS: Readonly<Record<keyof typeof DOCUMENTS, IsThere>> = {
  "/board": titled("Boards"),
  "/board/[id]": titled("Shop"),
  "/lab": titled("Sidebar"),
};
/** All pages of this app, for whoever is signed in or not. */
function pagesFor(who: "user" | null, chat: string, board: string): (readonly [string, IsThere])[] {
  const all = { ...Object.fromEntries(Object.keys(PAGES).map((path) => [path, isTaken])), ...RUNS };
  // Who is signed in has nothing to do where one signs in, and nobody else comes to a board
  const isLeftOut = who === null ? "/board/[id]" : "/auth/login";
  return Object.entries({ ...all, "/nowhere": isTaken })
    .filter(([address]) => address !== isLeftOut)
    .map(([address, runs]) => [address.replace("[chatId]", chat).replace("[id]", board), runs]);
}

const ELSEWHERE = "https://elsewhere.example/stranger.js";
/** Somebody has put two scripts into the HTML, before anything of ours. `hasPolicy`: the page still has its own. */
async function putInto(page: Page, hasPolicy: boolean): Promise<void> {
  // Of a page that comes from a test, the browser doesn't know that it's from this computer
  await page.context().grantPermissions(["local-network-access"]);
  await page.route(ELSEWHERE, (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'stranger("a file from elsewhere")' }),
  );
  await page.route(addressOf("/**"), async (route) => {
    if (!route.request().isNavigationRequest()) {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    const early = `<script>stranger("the HTML")</script><script src="${ELSEWHERE}"></script>`;
    const html = (await response.text()).replace("<title>", `${early}$&`);
    const bare = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/u, "");
    expect(bare).not.toBe(html);
    await route.fulfill({ response, body: hasPolicy ? html : bare });
  });
}
/** And this comes while the page runs. */
const putLater = (page: Page): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- no page has a button for it
  page.evaluate(async () => {
    const [script, place] = [document.createElement("script"), document.createElement("div")];
    script.textContent = 'stranger("an element")';
    place.innerHTML = `<img src="/none.png" onerror="stranger('an attribute')" />`;
    document.body.append(script, place);
    location.href = "javascript:stranger('an address')";
    // oxlint-disable-next-line typescript/no-implied-eval -- that's just what has to be refused
    setTimeout('stranger("a string")');
    // Until each of them has had its turn
    await new Promise((go) => {
      setTimeout(go, 50);
    });
  });

test.describe("on every page", () => {
  test.skip(({ isMobile }) => isMobile, "a page has the same policy on every screen");

  for (const [visitor, who] of [
    ["somebody who is signed in", "user"],
    ["a visitor", null],
  ] as const) {
    test(`all that is ours works, for ${visitor}`, async ({ open, rows, seeded }) => {
      const board = await rows.board("Shop", { user: "Read" });
      const page = await open(who, "/nowhere");
      for (const [path, runs] of pagesFor(who, seeded.chatId, board)) {
        await page.goto(addressOf(path), { waitUntil: "commit" });
        await runs(page);
      }
    });
  }

  test("nothing else runs, and the page goes on as if it weren't there", async ({
    open,
    rows,
    seeded,
  }) => {
    const board = await rows.board("Shop", { user: "Read" });
    const page = await open("user", "/nowhere", "Refused by its script-src");
    const strangers = await strangersOn(page);
    await putInto(page, true);
    for (const [path, runs] of pagesFor("user", seeded.chatId, board)) {
      await page.goto(addressOf(path), { waitUntil: "commit" });
      await runs(page);
      await putLater(page);
      expect(strangers, path).toEqual([]);
    }
    // A page that lacks a file of its own loads again after two seconds. This one lacks nothing
    let loads = 0;
    page.on("domcontentloaded", () => {
      loads += 1;
    });
    const from = Date.now();
    await expect(() => {
      expect(Date.now() - from).toBeGreaterThan(3_000);
    }).toPass();
    expect(loads).toBe(0);
    expect(strangers).toEqual([]);
  });

  test("it's the policy that does this: without it, all of that would run", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const strangers = await strangersOn(page);
    await putInto(page, false);
    await page.goto(addressOf("/chats"));
    await isTaken(page);
    await putLater(page);
    const all = ["the HTML", "a file from elsewhere", "an element", "an attribute"];
    await expect
      .poll(() => [...strangers].sort())
      .toEqual([...all, "an address", "a string"].sort());
  });
});

test("the service worker runs, too, which shows notifications", async ({ isMobile, open }) => {
  test.skip(isMobile, "a page has the same policy on every screen");
  const page = await open("user", "/account");
  await isTaken(page);
  // The page only asks for it when the app has a key for pushes (env.example), and this one has none.
  // Its code comes from the API, whose address stands in its own
  const worker = `/sw.js?apiUrl=${encodeURIComponent(API_URL)}`;
  // oxlint-disable-next-line project/by-role-and-name -- nothing on the page shows it
  const runs = await page.evaluate(async (address) => {
    await navigator.serviceWorker.register(address);
    const { active } = await navigator.serviceWorker.ready;
    return active?.scriptURL;
  }, worker);
  expect(runs).toBe(addressOf(worker));
  // Whoever writes another address there gets nothing from it
  const headers = (await page.request.get(addressOf("/sw.js"))).headers();
  expect(headers["content-security-policy"]).toContain(`script-src 'self' ${API_URL}`);
});

/**
 * Nobody's picture is on its way there.
 * quickdraw-ui, to go with a later version: as somebody leaves a page, it draws what has come in that moment. Chrome
 * takes a picture that begins to load then for a ping, and the page's policy refuses that. Nobody sees it.
 */
const WITHOUT_PEOPLE = "/logo.png";
test("what somebody writes is only words, on every page that shows it", async ({ open, rows }) => {
  const [picture, script, address] = [
    '<img src=x onerror=stranger("a picture")>',
    '<script>stranger("a script")</script>',
    'javascript:stranger("an address")',
  ] as const;
  await rows.rename("admin", picture, "https://elsewhere.example/face.png");
  await rows.rename("moderator", script, `https://elsewhere.example/" onerror="stranger('a face')`);
  const chat = await rows.chat(script, { admin: "Admin", moderator: "Read", user: "Read" });
  await rows.messages(chat, "admin", [script]);
  await rows.messages(chat, "moderator", [picture, address]);
  const board = await rows.board(picture, { user: "Read" });
  // ── quickdraw-game:start ──
  await rows.scores({ admin: 90, moderator: 40 });
  // ── quickdraw-game:end ──
  for (const [who, path, ...words] of [
    ["user", "/chats", script],
    ["user", `/chats/${chat}`, picture, script, address],
    ["user", "/board", picture],
    // ── quickdraw-game:start ──
    ["user", "/scores", picture, script],
    // ── quickdraw-game:end ──
    ["admin", "/profile", picture],
    ["admin", "/account", picture],
    ["admin", "/admin"],
  ] as const) {
    const page = await open(who, WITHOUT_PEOPLE);
    const strangers = await strangersOn(page);
    await page.goto(addressOf(path));
    for (const each of words) {
      const shown = page.getByText(each, { exact: true }).filter({ visible: true });
      await expect(shown, `${path}: ${each}`).not.toHaveCount(0);
    }
    // The menu about oneself has one's name on every page
    if (who === "admin") await openMine(page, picture);
    expect(strangers, path).toEqual([]);
  }
  // And whoever knocks at a board stands on it with their name
  const [host, guest] = [
    await open("admin", WITHOUT_PEOPLE),
    await open("moderator", WITHOUT_PEOPLE),
  ];
  const strangers = [await strangersOn(host), await strangersOn(guest)];
  for (const page of [host, guest]) await page.goto(addressOf(`/board/${board}`));
  await expect(host.getByRole("heading", { name: picture, exact: true })).toBeVisible();
  await guest.getByRole("button", { name: "Knock" }).click();
  await expect(host.getByText(`${script} would like to come in`)).toBeVisible();
  expect(strangers.flat()).toEqual([]);
});
