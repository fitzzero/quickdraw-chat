// Whoever has set larger letters in their browser gets all words of the quickdraw-ui app's pages in that size, and
// can read every one of them, also in all that opens there.

import type { Page } from "playwright/test";
import { addressOf, expect, test, type Person } from "../fixtures.js";
import { badWords, setLetters, sizes } from "../letters.js";
import { isTaken, makeMistakes } from "../pages-steps.js";
import { details, main, menu, openMine } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does all of this");

/** No row has room for all of it, and no menu has either. */
const NAME = "Weekend trip to the mountains with everybody";
/** Whose address is one word, and longer than any line in the menu, whichever font this computer has. */
const LONG = "Wilhelmina Featherstonehaugh";

/** What one does on a page, so that something opens. */
type Opens = (page: Page) => Promise<unknown>;
const press =
  (name: string | RegExp, isInFrame = false): Opens =>
  (page) =>
    (isInFrame ? page : main(page)).getByRole("button", { name }).click();

/** A page, who sees it, and all that opens there. */
interface View {
  readonly who: Person | typeof LONG | null;
  readonly path: string;
  /** What stands there once the server has answered. Before that, the page has fewer words. */
  readonly has?: string;
  readonly opens?: readonly Opens[];
}
const VIEWS: Readonly<Record<string, readonly View[]>> = {
  "the home page, and its code": [{ who: null, path: "/", opens: [press("Admin")] }],
  "the menus of a page": [
    {
      who: "user",
      path: "/chats",
      has: NAME,
      opens: [(page) => openMine(page, "Demo User"), press(/^Chats$/u, true)],
    },
    { who: LONG, path: "/nowhere", opens: [(page) => openMine(page, LONG)] },
  ],
  "all chats, and the dialog for a new one": [
    { who: "user", path: "/chats", has: NAME, opens: [press("New Chat")] },
  ],
  "a chat, and what stands beside it": [
    {
      who: "admin",
      path: `/chats/${NAME}`,
      has: "Bring a map",
      opens: [(page) => details(page, page.getByRole("button", { name: "Delete Chat" }))],
    },
  ],
  "one's own pages": [
    { who: LONG, path: "/profile", has: LONG, opens: [press("Edit display name")] },
    { who: LONG, path: "/account", has: LONG, opens: [press("Sign Out All Devices")] },
  ],
  "the admins' page": [{ who: "admin", path: "/admin", has: "Documents" }],
  "every input, and of what is wrong there": [
    { who: "user", path: "/inputs", has: "Each one saves by itself", opens: [makeMistakes] },
  ],
  "what somebody gets who isn't signed in": [
    { who: null, path: "/auth/login" },
    { who: null, path: "/profile" },
    { who: null, path: "/nowhere" },
  ],
  // ── quickdraw-game:start ──
  "the high scores": [{ who: "user", path: "/scores", has: "12345" }],
  // ── quickdraw-game:end ──
  "all boards": [
    { who: "user", path: "/board", has: NAME, opens: [press("New"), press(/^Leave /u)] },
  ],
};

for (const [what, views] of Object.entries(VIEWS)) {
  test(`in letters twice as large, one can read each word of ${what}`, async ({ open, rows }) => {
    const chat = await rows.chat(NAME, { admin: "Admin", user: "Read", moderator: "Read" });
    const words = ["Who's in for Saturday? The forecast says sun until three.", "Bring a map"];
    await rows.messages(chat, "moderator", words);
    await rows.messages(chat, "admin", ["I'll come by at three", "ok"]);
    await rows.board(NAME, { user: "Read" });
    // ── quickdraw-game:start ──
    await rows.scores({ user: 12_345, moderator: 7 }, 12);
    // ── quickdraw-game:end ──
    const long = { id: await rows.user(LONG) };
    for (const { who, path, has, opens = [] } of views) {
      const page = await open(who === LONG ? long : who, "/nowhere");
      await setLetters(page, 2);
      for (const each of [undefined, ...opens]) {
        await page.goto(addressOf(path.replace(NAME, chat)));
        // The boards are a document of their own
        if (path !== "/board") await isTaken(page);
        if (has !== undefined) await expect(main(page).getByText(has)).toBeVisible();
        await each?.(page);
        await expect.poll(() => badWords(page), path).toEqual([]);
      }
    }
  });
}

test("the words at the end of a sign-in are in that size, too", async ({ browser, isMobile }) => {
  test.skip(isMobile, "that page is the same on every screen");
  // With its script, it has gone on before anybody reads them
  const window = await browser.newContext({ javaScriptEnabled: false });
  const page = await window.newPage();
  await page.goto(addressOf("/auth/callback"));
  const words = page.getByText("Completing sign in…");
  await expect(words).toHaveCSS("font-size", "16px");
  await setLetters(page, 2);
  await expect(words).toHaveCSS("font-size", "32px");
  await window.close();
});

test("a page that is open gets other letters at once", async ({ open }) => {
  const page = await open("user", "/chats");
  await isTaken(page);
  /** How large the letters of its title are. */
  const size = async (): Promise<number> => {
    const title = (await sizes(page)).find((one) => one.startsWith("Your Chats: "));
    return Number.parseFloat(title?.split(": ")[1] ?? "");
  };
  const usual = await size();
  await setLetters(page, 2);
  await expect.poll(size).toBe(2 * usual);
  // And so does whatever comes after it
  await menu(page, "Boards");
  await expect(page).toHaveURL(addressOf("/board"));
  await page.goBack();
  await expect.poll(size).toBe(2 * usual);
  await setLetters(page, 1);
  await expect.poll(size).toBe(usual);
});
