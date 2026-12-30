// Whoever has set larger letters in their browser gets all words of the quickdraw-ui app's pages in that size, and
// can read every one of them, also in all that opens there.

import type { Page } from "playwright/test";
import { addressOf, expect, test, type Person } from "../fixtures.js";
import { badWords, setLetters, sizes } from "../letters.js";
import { isTaken } from "../pages-steps.js";
import { details, main, menu, openMine } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does all of this");

/** No row has room for all of it, and no menu has either. */
const NAME = "Weekend trip to the mountains with everybody";

/** What one does on a page, so that something opens. */
type Opens = (page: Page) => Promise<unknown>;
const press =
  (name: string | RegExp, isInFrame = false): Opens =>
  (page) =>
    (isInFrame ? page : main(page)).getByRole("button", { name }).click();

/** A page, who sees it, and all that opens there. */
interface View {
  readonly who: Person | null;
  readonly path: string;
  readonly opens?: readonly Opens[];
}
const VIEWS: Readonly<Record<string, readonly View[]>> = {
  "the home page, and its code": [{ who: null, path: "/", opens: [press("Admin")] }],
  "the menus of a page": [
    {
      who: "user",
      path: "/chats",
      opens: [(page) => openMine(page, "Demo User"), press(/^Chats$/u, true)],
    },
  ],
  "all chats, and the dialog for a new one": [
    { who: "user", path: "/chats", opens: [press("New Chat")] },
  ],
  "a chat, and what stands beside it": [
    {
      who: "admin",
      path: `/chats/${NAME}`,
      opens: [(page) => details(page, page.getByRole("button", { name: "Delete Chat" }))],
    },
  ],
  "one's own pages": [
    { who: "user", path: "/profile", opens: [press("Edit display name")] },
    { who: "user", path: "/account", opens: [press("Sign Out All Devices")] },
  ],
  "the admins' page": [{ who: "admin", path: "/admin" }],
  "what somebody gets who isn't signed in": [
    { who: null, path: "/auth/login" },
    { who: null, path: "/profile" },
    { who: null, path: "/nowhere" },
  ],
  // ── quickdraw-game:start ──
  "the high scores": [{ who: "user", path: "/scores" }],
  // ── quickdraw-game:end ──
  "all boards": [{ who: "user", path: "/board", opens: [press("New"), press(/^Leave /u)] }],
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
    for (const { who, path, opens = [] } of views) {
      const page = await open(who, "/nowhere");
      await setLetters(page, 2);
      for (const each of [undefined, ...opens]) {
        await page.goto(addressOf(path.replace(NAME, chat)));
        // The boards are a document of their own
        if (path !== "/board") await isTaken(page);
        await each?.(page);
        await expect.poll(() => badWords(page), path).toEqual([]);
      }
    }
  });
}

test("a page that is open gets other letters at once, and so do all others", async ({ open }) => {
  const page = await open("user", "/chats");
  await isTaken(page);
  /** How large the letters of the page's title are. */
  const size = async (title: string): Promise<number> => {
    const found = (await sizes(page)).find((one) => one.startsWith(`${title}: `));
    return Number.parseFloat(found?.slice(title.length + 2) ?? "");
  };
  const usual = await size("Your Chats");
  await setLetters(page, 2);
  await expect.poll(() => size("Your Chats")).toBe(2 * usual);
  await menu(page, "Boards");
  await expect(page).toHaveURL(addressOf("/board"));
  await page.goBack();
  await expect.poll(() => size("Your Chats")).toBe(2 * usual);
  await setLetters(page, 1);
  await expect.poll(() => size("Your Chats")).toBe(usual);
});
