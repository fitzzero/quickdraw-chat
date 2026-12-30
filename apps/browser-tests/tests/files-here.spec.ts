// Which files the quickdraw-ui app's pages ask the web server for: all of their code at once, and none a
// second time that can't have changed.

import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { isTaken, leave, openSilent } from "../pages-steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has these files");

/** Whoever is signed in sees each page, and a visitor what stands in the place of the private ones. */
const VISITORS = [
  ["somebody who is signed in", "user"],
  ["a visitor", null],
] as const;
/** Its pages. Whoever is signed in goes on from the sign-in at once. */
const pagesFor = (who: "user" | null, chatId: string): readonly string[] => [
  ...["/", "/chats", `/chats/${chatId}`, "/profile", "/account", "/admin"],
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
  demo,
  look,
  open,
}) => {
  test.skip(look === "quickdraw", "the HTML can't know which look somebody has chosen");
  const page = await open(null, "/nowhere");
  // Once the server has said who is here, quickdraw-core gets some more for itself
  await openSilent(page, "/nowhere");
  for (const path of pagesFor(null, demo.chatId)) {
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
      code.filter((name) => !named.includes(name)),
      path,
    ).toEqual([]);
  }
});

for (const [visitor, who] of VISITORS) {
  test(`a second visit asks for no file that has its version in its address, for ${visitor}`, async ({
    demo,
    open,
  }) => {
    const page = await open(who, "/nowhere");
    await isTaken(page);
    expect(await versionsAskedFor(page)).not.toEqual([]);
    for (const path of pagesFor(who, demo.chatId)) {
      const come = async (): Promise<void> => {
        await leave(page);
        await page.goto(addressOf(path));
        await isTaken(page);
      };
      await come();
      await come();
      expect(await versionsAskedFor(page), path).toEqual([]);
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
