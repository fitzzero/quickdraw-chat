// Which files the quickdraw-ui app's pages ask the web server for: all of their code at once, and none a
// second time that can't have changed. What draws them comes later, or never.

import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { isDrawing, isTaken, leave, loseWhatDraws, openSilent } from "../pages-steps.js";
import { main, say } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has these files");

/** Whoever is signed in sees each page, and a visitor what stands in the place of the private ones. */
const VISITORS = [
  ["somebody who is signed in", "user"],
  ["a visitor", null],
] as const;
/** Its pages. Whoever is signed in goes on from the sign-in at once. */
const pagesFor = (who: "user" | null, chatId: string): readonly string[] => [
  ...["/", "/chats", `/chats/${chatId}`, "/profile", "/account", "/admin", "/inputs"],
  ...(who === null ? ["/auth/login"] : []),
  // ── quickdraw-game:start ──
  "/scores",
  // ── quickdraw-game:end ──
];

/** What this page has loaded, and whether a server was asked for it, or the browser still had it. */
const filesOf = (page: Page): Promise<{ readonly name: string; readonly isAsked: boolean }[]> =>
  // oxlint-disable-next-line project/by-role-and-name -- only the browser knows its files
  page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((one) => one instanceof PerformanceResourceTiming)
      .map(({ name, transferSize }) => ({ name, isAsked: transferSize > 0 })),
  );
/** Code that has its name from what is in it. */
const isChunk = (name: string): boolean => name.includes("/_ui/chunks/");
/** What a page has asked for that has its version in its address: such a name, or the build. */
async function versionsAskedFor(page: Page): Promise<string[]> {
  const asked = (await filesOf(page)).filter(({ isAsked }) => isAsked);
  return asked.map(({ name }) => name).filter((name) => isChunk(name) || name.includes("?v="));
}

test("each page names in its HTML all of the code that it waits for", async ({
  look,
  open,
  seeded,
}) => {
  test.skip(look === "quickdraw", "the HTML can't know which look somebody has chosen");
  const page = await open(null, "/nowhere");
  // Once the server has said who is here, quickdraw-core gets some more for itself
  await openSilent(page, "/nowhere");
  // No page waits for what draws it: until that comes, the browser does
  const { lost } = await loseWhatDraws(page);
  for (const path of pagesFor(null, seeded.chatId)) {
    await page.goto(addressOf(path));
    await isTaken(page);
    // oxlint-disable-next-line project/by-role-and-name -- only the browser reads them
    const named = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLLinkElement>("link[rel=modulepreload]")].map(
        ({ href }) => href,
      ),
    );
    const code = (await filesOf(page)).map(({ name }) => name).filter((name) => isChunk(name));
    expect(code.length, path).toBeGreaterThan(0);
    // Whatever isn't there would come only after a script that has to come first
    expect(
      code.filter((name) => !named.includes(name) && !lost.has(name)),
      path,
    ).toEqual([]);
    // Named as well, it would share the line with all of these
    expect(
      named.filter((name) => lost.has(name)),
      path,
    ).toEqual([]);
  }
  expect(lost.size, "files that draw").toBeGreaterThan(0);
});

for (const [visitor, who] of VISITORS) {
  test(`a second visit asks for no file that has its version in its address, for ${visitor}`, async ({
    open,
    seeded,
  }) => {
    const page = await open(who, "/nowhere");
    await isTaken(page);
    expect(await versionsAskedFor(page)).not.toEqual([]);
    /** What has come so far. Some code comes late, and a visit can be over before it does: then the next one asks. */
    const had = new Set<string>();
    for (const path of pagesFor(who, seeded.chatId)) {
      const come = async (): Promise<void> => {
        for (const { name } of await filesOf(page)) had.add(name);
        await leave(page);
        await page.goto(addressOf(path));
        await isTaken(page);
      };
      await come();
      await come();
      const again = (await versionsAskedFor(page)).filter((name) => had.has(name));
      expect(again, path).toEqual([]);
    }
  });
}

test("a page whose style sheet doesn't come loads again, once the web server has it", async ({
  isMobile,
  open,
}) => {
  test.skip(isMobile, "a page asks for its files in the same way on every screen");
  const page = await open("user", "/nowhere");
  await leave(page);
  const server = { isWhole: false };
  // The one of the look that somebody has chosen
  await page.route(/\/_ui\/first\//u, (route) =>
    server.isWhole ? route.continue() : route.fulfill({ status: 502, body: "Bad gateway" }),
  );
  let loads = 0;
  page.on("domcontentloaded", () => {
    loads += 1;
  });
  await page.goto(addressOf("/chats"));
  await isTaken(page);
  server.isWhole = true;
  await expect.poll(() => loads).toBe(2);
  await isTaken(page);
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  expect(loads).toBe(2);
});

test("the browser never keeps a file that wasn't there, nor one of another build", async ({
  open,
}) => {
  const page = await open(null, "/nowhere");
  await isTaken(page);
  /** So often the web server hears of it when a page asks for it twice. */
  async function asks(file: string): Promise<number> {
    const address = addressOf(`/_ui/${file}`);
    // oxlint-disable-next-line project/by-role-and-name -- no page asks for these
    await page.evaluate(async (url) => {
      for (let time = 0; time < 2; time += 1) await (await fetch(url)).blob();
    }, address);
    return (await filesOf(page)).filter(({ name, isAsked }) => isAsked && name === address).length;
  }
  const [own = ""] = (await versionsAskedFor(page)).flatMap(
    (name) => /\?v=[\d.]+/u.exec(name)?.[0] ?? [],
  );
  expect(await asks(`lab.js${own}`)).toBe(1);
  expect(await asks(`none.js${own}`)).toBe(2);
  expect(await asks("chunks/none.js")).toBe(2);
  // During a deploy, a new page can ask a server that still has the old file of that name
  expect(await asks("lab.js?v=1.1")).toBe(2);
});

test("each script runs once, whatever stands behind its address", async ({
  open,
  rows,
  seeded,
}) => {
  test.slow();
  const board = await rows.board("Sketch", { user: "Read" });
  const page = await open("user", "/nowhere");
  await isTaken(page);
  // A browser runs the same file twice when two addresses lead to it. So each one says under which it runs
  await page.route(/\/_ui\/.+\.js/u, async (route) => {
    const response = await route.fetch();
    const body = `${await response.text()}\n;(globalThis.ran ??= []).push(import.meta.url);`;
    await route.fulfill({ response, body });
  });
  const ownPages = pagesFor("user", seeded.chatId).map((path) => [path, isDrawing] as const);
  for (const [path, isThere] of [
    ...ownPages,
    ["/board", isDrawing],
    [`/board/${board}`, (at: Page) => expect(at.getByText("Sketch")).toBeVisible()],
    ["/lab", (at: Page) => expect(at.getByRole("figure")).not.toHaveCount(0)],
  ] as const) {
    await page.goto(addressOf(path));
    await isThere(page);
    // oxlint-disable-next-line project/by-role-and-name -- only its scripts know that
    const ran: unknown = await page.evaluate(() => Reflect.get(globalThis, "ran") as unknown);
    const files = (Array.isArray(ran) ? ran : []).map((one) => new URL(String(one)).pathname);
    expect(files.length, path).toBeGreaterThan(5);
    expect(
      files.filter((file, k) => files.indexOf(file) !== k),
      path,
    ).toEqual([]);
  }
});

test("a page that never gets what draws it goes on, and doesn't load again and again", async ({
  open,
  seeded,
}) => {
  const page = await open(null, "/nowhere");
  const { letCome } = await loseWhatDraws(page);
  const [said, loads]: [string[], string[]] = [[], []];
  page.on("console", (message) => {
    if (message.text().startsWith("quickdraw-ui:")) said.push(message.text());
  });
  page.on("domcontentloaded", () => loads.push(page.url()));
  const path = `/chats/${seeded.chatId}`;
  await page.goto(addressOf(path));
  await main(page).getByRole("link", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(path));
  await expect(page.getByText("Welcome to the demo chat!")).toBeVisible();
  // The pages before this one have said it as well
  said.length = 0;
  loads.length = 0;
  await say(page, "Nothing draws this");
  await expect(page.getByText("Nothing draws this")).toBeVisible();
  await expect(page.getByText("Sending…")).toBeHidden();
  // quickdraw-ui asks four times more before it says so. A page that loads again would have done that by then
  await expect.poll(() => said.length).toBe(1);
  expect(said[0]).toContain("the script that draws hasn't come");
  await isDrawing(page, false);
  // And it takes over as soon as it comes, on the page that is there
  letCome();
  // oxlint-disable-next-line project/by-role-and-name -- the browser's own word for a line that is back
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await isDrawing(page);
  await expect(page.getByText("Nothing draws this")).toHaveCount(1);
  expect({ said: said.length, loads }).toEqual({ said: 1, loads: [] });
});
