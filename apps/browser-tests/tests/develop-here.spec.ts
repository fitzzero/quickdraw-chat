// The quickdraw-ui app while somebody changes its code (`bun run dev`, src/dev).

import type { Locator, Page } from "playwright/test";
import { Copy } from "../develop-steps.js";
import { addressOf, expect, test as base } from "../fixtures.js";
import { pictureOf } from "../pages-steps.js";
import { details, topOf } from "../steps.js";

/** All tests of a worker share one, because it takes a while to start. */
const test = base.extend<{ copy: Copy }, { running: Copy }>({
  running: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's needs from this pattern
    async ({}, use) => {
      const copy = new Copy();
      try {
        await copy.start();
        await use(copy);
      } finally {
        copy.end();
      }
    },
    { scope: "worker", timeout: 60_000 },
  ],
  copy: async ({ running }, use) => {
    await use(running);
    running.takeBack();
  },
});
test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app is made like this");
test.use({ look: "quickdraw" });

const CHAT = "src/pages/chat-screen.ts";
/** The look that is on, and what one changes in it so that the bar gets redder. */
const LOOK = "src/looks/quickdraw.ts";
const REDDER = ["fill: { from: 0x181a2cff", "fill: { from: 0x881a2cff"] as const;
const lines = (count: number): string[] =>
  Array.from({ length: count }, (_, k) => `Line ${String(k + 1)}`);
const draftIn = (page: Page, name = "Type a message"): Locator =>
  page.getByRole("textbox", { name });
const titleIn = (page: Page): Locator => page.getByRole("textbox", { name: "Chat Title" });
/** What the bar says. */
const nameIn = (page: Page, name: string): Locator =>
  page.getByRole("banner").getByRole("heading", { name, exact: true });

/** Somebody is up in a long chat, has begun a message, and gives the chat another name right now. */
async function inTheMiddle(page: Page, chatId: string): Promise<Locator> {
  await page.goto(addressOf(`/chats/${chatId}`));
  const read = page.getByText("Line 20", { exact: true });
  await expect(page.getByText("Line 60", { exact: true })).toBeInViewport();
  await draftIn(page).fill("Half a sen");
  await read.scrollIntoViewIfNeeded();
  const rename = page.getByRole("button", { name: "Rename chat" });
  await details(page, rename);
  await rename.click();
  await page.keyboard.type("Another na");
  return read;
}

test("a change shows by itself, and nothing that was open is lost", async ({
  copy,
  open,
  rows,
}) => {
  const id = await rows.chat("Plans", { admin: "Admin" });
  await rows.messages(id, "admin", lines(60));
  const page = await open("admin", "/nowhere");
  await copy.leadTo(page);
  const read = await inTheMiddle(page, id);
  const before = await topOf(read);
  let loads = 0;
  page.on("load", () => {
    loads += 1;
  });
  const isAllThere = async (draft?: string): Promise<void> => {
    await expect(draftIn(page, draft)).toHaveValue("Half a sen");
    await expect(titleIn(page)).toHaveValue("Another na");
    await expect(titleIn(page)).toBeFocused();
    await expect.poll(async () => Math.abs((await topOf(read)) - before)).toBeLessThan(1);
  };

  copy.save("src/pages/chat-drawing.ts", "Type a message...", "Say something...");
  await isAllThere("Say something");

  const bar = page.getByRole("banner");
  const picture = await pictureOf(bar);
  copy.save(LOOK, ...REDDER);
  await expect.poll(async () => (await bar.screenshot()).toString("base64")).not.toBe(picture);
  await isAllThere("Say something");

  copy.save(CHAT, "  title ?? (closed", "  (title && `${title}, really`) ?? (closed");
  await expect(nameIn(page, "Plans, really")).toBeVisible();
  await isAllThere("Say something");
  expect(loads, "the page stays, with all of its code but this").toBe(0);

  // All pages begin with this one, so the page has to load. It goes on from here, and needs no first picture
  const html = page.waitForResponse((answer) => answer.request().isNavigationRequest());
  copy.save("src/pages/frame.ts", "const LATEST = 3;", "const LATEST = 2;");
  const sent = await (await html).text();
  expect(sent).toContain('<div id="page"></div>');
  // `open` hears what that refuses
  expect(sent).toContain('<meta http-equiv="Content-Security-Policy"');
  await expect.poll(() => loads).toBe(1);
  await expect(nameIn(page, "Plans, really")).toBeVisible();
  await isAllThere("Say something");

  copy.takeBack();
  await expect.poll(() => loads).toBe(2);
  await expect(nameIn(page, "Plans")).toBeVisible();
  await isAllThere();
});

test("another drawing asks the server for nothing, so older messages stay", async ({
  copy,
  open,
  rows,
}) => {
  const id = await rows.chat("Plans", { admin: "Admin" });
  await rows.messages(id, "admin", lines(70));
  const page = await open("admin", "/nowhere");
  await copy.leadTo(page);
  await page.goto(addressOf(`/chats/${id}`));
  await expect(page.getByText("Line 70", { exact: true })).toBeInViewport();
  const older = page.getByRole("button", { name: "Load older messages" });
  await older.scrollIntoViewIfNeeded();
  await older.click();
  await expect(page.getByText("Line 1", { exact: true })).toBeAttached();
  copy.save("src/pages/chat-drawing.ts", "Type a message...", "Say something...");
  await expect(draftIn(page, "Say something")).toBeVisible();
  await expect(page.getByText("Line 1", { exact: true })).toBeAttached();
});

test("whoever has to sign in keeps the menu that they have opened", async ({ copy, open }) => {
  const page = await open(null, "/nowhere");
  await copy.leadTo(page);
  await page.goto(addressOf("/chats"));
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  const look = page.getByRole("button", { name: /^Look: / });
  await look.or(page.getByRole("button", { name: "Open menu" })).click();
  const book = page.getByRole("button", { name: "Book", exact: true });
  await expect(book).toBeVisible();
  const change = ["Please sign in to view this page", "Nobody sees this page"] as const;
  copy.save("src/pages/nowhere-drawing.ts", ...change);
  await expect(page.getByText("Nobody sees this page")).toBeVisible();
  await expect(book).toBeVisible();
  copy.save("src/pages/nowhere-screen.ts", '"Sign In Required"', '"Who are you?"');
  await expect(page).toHaveTitle("Who are you?");
  await expect(book).toBeVisible();
});

test("the list of boards loads anew, and what somebody was typing is still there", async ({
  copy,
  open,
}) => {
  const page = await open("user", "/nowhere");
  await copy.leadTo(page);
  await page.goto(addressOf("/board"));
  await page.getByRole("button", { name: "New", exact: true }).click();
  const title = page.getByRole("dialog", { name: "New board" }).getByRole("textbox");
  await title.fill("The lamp sh");
  copy.save("src/board/boards-drawing.ts", 'title("Boards")', 'title("My boards")');
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(title).toHaveValue("The lamp sh");
});

test("a file that somebody is just writing never comes to the page half", async ({
  copy,
  open,
}) => {
  const page = await open("user", "/nowhere");
  await copy.leadTo(page);
  await page.goto(addressOf("/chats"));
  const bar = page.getByRole("banner");
  const before = await pictureOf(bar);
  // With nothing in it, the page would log an error, and `open` finds that
  copy.saveSlowly(LOOK, ...REDDER);
  await expect.poll(() => pictureOf(bar)).not.toBe(before);
});

test("somebody can also empty a file for good, and then the page says what is missing", async ({
  copy,
  open,
}) => {
  const page = await open("user", "/nowhere", "puts is not a function");
  await copy.leadTo(page);
  await page.goto(addressOf("/chats"));
  const bar = page.getByRole("banner");
  const before = await pictureOf(bar);
  copy.empty(LOOK);
  const line = page.getByRole("alert");
  await expect(line).toHaveText(`${LOOK}: puts is not a function`);
  copy.takeBack();
  await expect(line).toBeHidden();
  expect((await pictureOf(bar)) === before, "it looks as before").toBe(true);
});

test("the page says what is wrong in the code, and goes on", async ({ copy, open, rows }) => {
  const id = await rows.chat("Plans", { admin: "Admin" });
  await rows.messages(id, "admin", lines(60));
  const page = await open("admin", "/nowhere", "nobody is not defined");
  await copy.leadTo(page);
  await inTheMiddle(page, id);
  const line = page.getByRole("alert");
  const isThere = async (): Promise<void> => {
    await expect(nameIn(page, "Plans")).toBeVisible();
    await expect(draftIn(page)).toHaveValue("Half a sen");
    await expect(titleIn(page)).toHaveValue("Another na");
  };

  copy.save(CHAT, "new Resting(5);", "new Resting(5;");
  await expect(line).toHaveText(/^src\/pages\/chat-screen\.ts:\d+: Expected "\)" but found ";"$/u);
  await isThere();
  copy.takeBack();
  await expect(line).toBeHidden();

  // Only whoever runs it finds that
  copy.save(CHAT, "new Resting(5);", "new Resting(5); nobody.knows;");
  await expect(line).toHaveText(`${CHAT}: nobody is not defined`);
  await isThere();
  copy.takeBack();
  await expect(line).toBeHidden();
  copy.save("src/pages/frame.ts", "const LATEST = 3;", "const LATEST = nobody.knows;");
  await expect(line).toHaveText("src/pages/frame.ts: nobody is not defined");
  await isThere();
  copy.takeBack();
  await expect(line).toBeHidden();
  await isThere();
});
