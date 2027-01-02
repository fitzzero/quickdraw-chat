// The same pages in five looks. A look says how things look, and never what is there or where it is.

import type { Locator, Page } from "playwright/test";
import { EACH_LOOK, type LookName } from "../../web-experimental/src/looks/names.js";
import { standInARow } from "../board-steps.js";
import { type Area, paleWords, withoutCard } from "../contrast.js";
import { keeps } from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import {
  choiceOf,
  choose,
  filesOfLooks,
  hasArrived,
  // ── quickdraw-game:start ──
  isComing,
  // ── quickdraw-game:end ──
  nameOf,
} from "../look-steps.js";
import {
  // ── quickdraw-game:start ──
  holdCode,
  isDrawing,
  // ── quickdraw-game:end ──
  isTaken,
  loseWhatDraws,
  makeMistakes,
  pictureOf,
  places,
} from "../pages-steps.js";
import { main, menu, openMine, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has them");

/** Whoever opens a page next has chosen this look before. */
const keep = (page: Page, look: LookName): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- what the device keeps
  page.evaluate((kept) => {
    localStorage.setItem("quickdraw-look", kept);
  }, look);

/** Scrolls to the end of the home page, where a window that is high enough has all its words at once. */
async function goToEnd(page: Page): Promise<void> {
  const [title, end] = [
    main(page).getByRole("heading", { level: 1 }),
    main(page).getByText("MIT licensed", { exact: false }),
  ];
  await end.scrollIntoViewIfNeeded();
  for (const one of [title, end]) await expect(one).toBeInViewport({ ratio: 1 });
}
/**
 * Where the ground of the home page is darkest, and only the ground is there: two rows of its dots. The names of the
 * looks and their shadow are further down.
 */
const lowerEnd = (width: number, height: number): Area => [
  width - 24,
  height - 160,
  width,
  height - 96,
];

test.describe("nothing moves when somebody takes another look", () => {
  /** All that a page says about its look, in the words of the first one. */
  const inBones = (line: string, look: LookName): string =>
    line
      .replace(new RegExp(`(?<=^button ◐|^paragraph )${nameOf(look)}(?=:)`, "u"), nameOf("bones"))
      .replace(/“.+” is bright, by day and at night/u, "As on your device, until you switch it")
      .replace("Kept here, whatever your device says", "As on your device, until you switch it");

  /** Takes each of them, and goes back again, on the page with this title. */
  async function nothingMoves(page: Page, name: string): Promise<void> {
    // On a desk, the name of a chat is there once more, beside it
    await expect(page.getByRole("heading", { name, exact: true })).not.toHaveCount(0);
    await choiceOf(page, "bones");
    const before = await places(page);
    for (const look of [...EACH_LOOK.slice(1), "bones"] as const) {
      await choose(page, look);
      await hasArrived(page, look);
      const now = (await places(page)).map((line) => inBones(line, look));
      expect(now, nameOf(look)).toEqual(before);
    }
  }

  // Each look takes its time to arrive, so every page has a test of its own
  for (const [path, name] of [
    ["/", "Everything wired, nothing hidden"],
    ["/profile", "Profile"],
    ["/account", "Account Settings"],
    ["/chats", "Your Chats"],
    ["/chats/[chatId]", "Welcome 👋"],
    ["/admin", "Access Denied"],
    ["/inputs", "Every input"],
    ["/nowhere", "Not Found"],
  ] as const) {
    test(`on ${path}, for somebody who is signed in`, async ({ open, seeded }) => {
      await nothingMoves(await open("user", path.replace("[chatId]", seeded.chatId)), name);
    });
  }
  test("on /admin, for somebody who may look after something", async ({ open }) => {
    await nothingMoves(await open("admin", "/admin"), "Admin Dashboard");
  });

  // ── quickdraw-game:start ──
  test("nor in a list, with its first three places", async ({ open, rows }) => {
    await rows.scores({ user: 40, admin: 90, moderator: 7 });
    await nothingMoves(await open("user", "/scores"), "High Scores");
  });
  // ── quickdraw-game:end ──

  test("and where nobody can choose, a page is the same in each of them", async ({ open }) => {
    for (const [path, name] of [
      ["/auth/login", "Welcome"],
      ["/board", "Boards"],
    ] as const) {
      const page = await open(null, path);
      let before: string[] = [];
      for (const look of EACH_LOOK) {
        await keep(page, look);
        await page.reload();
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
        await isTaken(page);
        const now = await places(page);
        if (before.length === 0) before = now;
        expect(now, nameOf(look)).toEqual(before);
      }
    }
  });
});

test.describe("one can read all words, whatever is behind them", () => {
  test.slow();

  /** Presses something that asks a question over the page. */
  async function ask(page: Page, name: string | RegExp): Promise<void> {
    await main(page).getByRole("button", { name }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  }
  /** What there is to read, and what one does to see it. */
  const MOMENTS: readonly (readonly [
    path: string,
    title: string,
    does?: (page: Page) => Promise<unknown>,
  ])[] = [
    ["/", "Everything wired, nothing hidden", goToEnd],
    ["/", "Everything wired, nothing hidden", (page) => ask(page, /^Typed realtime/u)],
    ["/chats", "Your Chats"],
    ["/chats", "Your Chats", (page) => ask(page, "New Chat")],
    ["/chats", "Your Chats", (page) => openMine(page, "Demo User")],
    ["/chats", "Your Chats", (page) => choiceOf(page, "bones")],
    ["/chats/[chatId]", "Welcome 👋"],
    ["/account", "Account Settings"],
    ["/profile", "Profile"],
    ["/admin", "Admin Dashboard"],
    ["/admin", "Access Denied"],
    ["/inputs", "Every input"],
    ["/inputs", "Every input", makeMistakes],
    // ── quickdraw-game:start ──
    ["/scores", "High Scores"],
    // ── quickdraw-game:end ──
    ["/nowhere", "Not Found"],
    ["/board", "Boards"],
    ["/auth/login", "Welcome"],
  ];
  /** Whatever stands on the page, and the same as if a hand were on all of it. */
  async function paleIn(page: Page, where: string, ground?: Area): Promise<string[]> {
    const pale: string[] = [];
    for (const hand of [undefined, ":hover", ":active"] as const) {
      const found = await paleWords(page, hand, ground);
      pale.push(...found.map((why) => `${where}${hand ?? ""}: ${why}`));
    }
    return pale;
  }

  for (const [look, light] of [
    ...EACH_LOOK.map((name) => [name, "light"] as const),
    // Only the bones look otherwise at night
    ["bones", "dark"] as const,
  ]) {
    test(`in ${nameOf(look)}${light === "dark" ? ", at night" : ""}`, async ({
      isMobile,
      open,
      rows,
      seeded,
      viewport,
    }) => {
      // ── quickdraw-game:start ──
      await rows.scores({ user: 40, admin: 90, moderator: 7 }, 3);
      // ── quickdraw-game:end ──
      await rows.board("The lamp shop", { user: "Moderate" });
      const windows = [await open("user"), await open(null), await open("admin")];
      const pale: string[] = [];
      for (const page of windows) {
        await withoutCard(page);
        await page.emulateMedia({ colorScheme: light, reducedMotion: "reduce" });
        await keeps(page, { look });
      }
      const { width } = viewport ?? { width: 1280 };
      const [mine, nobodys, admins] = windows;
      for (const [path, title, does] of MOMENTS) {
        const others = title === "Admin Dashboard" ? admins : mine;
        const page = path === "/auth/login" ? nobodys : others;
        if (page === undefined) continue;
        // So high that one sees all of it. Only the home page is longer, and on a phone still longer. Its first screen grows
        // along with the window, so all its words are there at once only at its end
        const home = isMobile ? 6_000 : 3_200;
        await page.setViewportSize({ width, height: path === "/" ? home : 1_400 });
        await page.goto(addressOf(path.replace("[chatId]", seeded.chatId)));
        await isTaken(page);
        await expect(page.getByRole("heading", { name: title, exact: true })).not.toHaveCount(0);
        await does?.(page);
        const ground = does === goToEnd ? lowerEnd(width, home) : undefined;
        pale.push(...(await paleIn(page, path, ground)));
      }
      expect(pale).toEqual([]);
    });
  }
});

test("a line that something covers in part is measured where one still sees it", async ({
  open,
}) => {
  const page = await open(null);
  await withoutCard(page);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await keeps(page, { look: "day" });
  await page.goto(addressOf("/"));
  await isTaken(page);
  const line = main(page).getByText("What you get", { exact: true });
  // oxlint-disable-next-line project/by-role-and-name -- no look has a color that nobody can read, so the test gives it one
  await line.evaluate((element) => {
    element.style.color = "white";
  });
  // The bar is 56 pixels high, so it lies over the upper half of the line
  const by = Math.round((await topOf(line)) - 48);
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, by);
  await expect.poll(async () => Math.abs((await topOf(line)) - 48)).toBeLessThan(1);
  expect(await paleWords(page)).toEqual([expect.stringContaining("What you get")]);
});

// ── quickdraw-game:start ──
test.describe("somebody who changes the look while a page is on its way", () => {
  /** High Scores is there in this look, and looks as after loading it again. */
  async function isRight(page: Page, look: LookName): Promise<void> {
    const title = page.getByRole("heading", { name: "High Scores" });
    await expect(title).toBeVisible();
    // Until a wave gets there, the title stands still, too, and still has the old look
    await isDrawing(page);
    await hasArrived(page, look);
    const picture = await pictureOf(title);
    await page.reload();
    await expect(title).toBeVisible();
    await isTaken(page);
    await isComing(page, look);
    await isDrawing(page);
    expect((await pictureOf(title)) === picture, "it looks as after loading it again").toBe(true);
  }

  test("has the new look on it", async ({ open }) => {
    const page = await open("user", "/nowhere");
    // All looks are there already, and only the page isn't
    for (const look of [...EACH_LOOK, "bones"] as const) await choose(page, look);
    const code = await holdCode(page);
    await menu(page, "High Scores");
    await code.isAsked();
    await choose(page, "quickdraw");
    code.letGo();
    await isRight(page, "quickdraw");
  });

  test("and back, has the old one", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const code = await holdCode(page);
    await choose(page, "quickdraw");
    await code.isAsked();
    code.letPass();
    await menu(page, "High Scores");
    // The page doesn't wait for the file of a look
    await expect(page.getByRole("heading", { name: "High Scores" })).toBeVisible();
    await choose(page, "bones");
    code.letGo();
    // So the menu with the looks is open on it, and stays so
    await page.keyboard.press("Escape");
    await isRight(page, "bones");
  });
});
// ── quickdraw-game:end ──

test("the look stays on the device, for each page and after loading again", async ({ open }) => {
  const page = await open("user", "/nowhere");
  await choose(page, "book");
  await menu(page, "Chats");
  await expect(page).toHaveURL(addressOf("/chats"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await choiceOf(page, "book");
  await expect(
    page.getByRole("button", { name: "Book", exact: true, pressed: true }),
  ).toBeVisible();
});

test.describe("whoever has chosen no look", () => {
  test.use({ look: "usual" });
  /** The one that is on, by the names on the home page. */
  const isOn = (page: Page, look: LookName): Promise<void> =>
    expect(page.getByRole("button", { pressed: true })).toHaveText(nameOf(look));

  test("sees Day by day and Quickdraw at night, as bright as the device is right now", async ({
    open,
  }) => {
    const page = await open("user", "/");
    await isOn(page, "day");
    await page.emulateMedia({ colorScheme: "dark" });
    await isOn(page, "quickdraw");
    await page.reload();
    await isOn(page, "quickdraw");
    await page.emulateMedia({ colorScheme: "light" });
    await isOn(page, "day");
  });

  test("goes with the device again after choosing what they would see anyway", async ({ open }) => {
    const page = await open("user", "/");
    await choose(page, "office");
    await page.emulateMedia({ colorScheme: "dark" });
    await isOn(page, "office");
    await choose(page, "quickdraw");
    await page.emulateMedia({ colorScheme: "light" });
    await isOn(page, "day");
    await choose(page, "quickdraw");
    await page.reload();
    await isOn(page, "quickdraw");
  });

  test("gets from one to the other with the switch for the night, and Office has only a day", async ({
    open,
  }) => {
    const page = await open("user", "/account");
    const dark = page.getByRole("switch", { name: "Dark Mode" });
    const isWorn = async (look: LookName): Promise<void> => {
      await choiceOf(page, look);
      const name = nameOf(look);
      await expect(page.getByRole("button", { name, exact: true, pressed: true })).toBeVisible();
      await page.keyboard.press("Escape");
    };
    await expect(dark).not.toBeChecked();
    await dark.click();
    await expect(dark).toBeChecked();
    await expect(main(page).getByText(/^Kept here/u)).toBeVisible();
    await isWorn("quickdraw");
    await page.reload();
    await expect(dark).toBeChecked();
    await dark.click();
    await expect(dark).not.toBeChecked();
    await isWorn("day");
    await choose(page, "office");
    await page.keyboard.press("Escape");
    await expect(main(page).getByText("“Office” is bright, by day and at night")).toBeVisible();
    await expect(dark).toBeDisabled();
  });
});

test("nobody loads a look that they don't wear, nor its letters", async ({ open }) => {
  const filesOf = await filesOfLooks(await open("user"));
  for (const look of EACH_LOOK) {
    const visit = await open(null);
    const asked: string[] = [];
    visit.on("request", (request) => asked.push(new URL(request.url()).pathname));
    // That comes later in every look, and has some of quickdraw-ui in it that others need at once
    await loseWhatDraws(visit);
    await keeps(visit, { look });
    await visit.goto(addressOf("/chats"));
    await isTaken(visit);
    const own = filesOf(look);
    const others = EACH_LOOK.flatMap(filesOf).filter((file) => !own.includes(file));
    expect(
      asked.filter((path) => others.some((file) => path.endsWith(file))),
      look,
    ).toEqual([]);
    // And its own ones are asked for at once
    expect(
      own.filter((file) => !asked.some((path) => path.endsWith(file))),
      look,
    ).toEqual([]);
    // Otherwise the windows of all looks stay open until the end. What is still on its way then is no error
    await visit.unrouteAll({ behavior: "ignoreErrors" });
    await visit.context().close();
  }
});

/** How large one sees it, once it stands still. Whatever comes toward the hand looks larger. */
async function sizeOf(what: Locator): Promise<number> {
  await pictureOf(what);
  return (await what.boundingBox())?.width ?? 0;
}
const chat = (page: Page): Locator => main(page).getByRole("link", { name: /^Welcome/u });
/** In these, what one can press is a thing that comes off the page. */
const SOLID: ReadonlySet<LookName> = new Set(["quickdraw", "day", "book"]);

test.describe("a chat in the list", () => {
  test("comes toward the mouse in the glass and in the book, goes in when pressed, and stays flat elsewhere", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    const welcome = chat(page);
    const flat = await sizeOf(welcome);
    for (const look of EACH_LOOK) {
      await choose(page, look);
      await page.keyboard.press("Escape");
      await page.mouse.move(2, 2);
      expect(await sizeOf(welcome), nameOf(look)).toBe(flat);
      await welcome.hover();
      const isLarger = (await sizeOf(welcome)) > flat;
      expect(isLarger, `${nameOf(look)}, below the mouse`).toBe(SOLID.has(look));
      await page.mouse.down();
      const isSmaller = (await sizeOf(welcome)) < flat;
      expect(isSmaller, `${nameOf(look)}, held down`).toBe(SOLID.has(look));
      // Whoever lets go elsewhere has pressed nothing
      await page.mouse.move(2, 2);
      await page.mouse.up();
      expect(await sizeOf(welcome)).toBe(flat);
    }
    await expect(page).toHaveTitle("Your Chats");
  });

  test("is the only thing that does: what stands in the bar and in the menu stays flat", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    for (const look of SOLID) {
      await choose(page, look);
      await page.keyboard.press("Escape");
      const others = [
        page.getByRole("button", { name: "Chats", exact: true }),
        page.getByRole("button", { name: `Look: ${nameOf(look)}` }),
        page.getByRole("button", { name: "Hide the latest chats" }),
        page.getByRole("link", { name: "Welcome 👋", exact: true }),
        page.getByRole("button", { name: "Demo User" }),
      ];
      for (const other of others) {
        const flat = await sizeOf(other);
        await other.hover();
        expect(await sizeOf(other)).toBe(flat);
      }
    }
  });

  test("only goes in for whoever wants less motion", async ({ isMobile, open }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choose(page, "quickdraw");
    await page.keyboard.press("Escape");
    const welcome = chat(page);
    const flat = await sizeOf(welcome);
    await welcome.hover();
    expect(await sizeOf(welcome)).toBe(flat);
    await page.mouse.down();
    expect(await sizeOf(welcome)).toBeLessThan(flat);
  });

  test("goes in below a finger", async ({ hasTouch, open }) => {
    test.skip(!hasTouch, "a desk has a mouse");
    const page = await open("user", "/chats");
    await choose(page, "quickdraw");
    await page.keyboard.press("Escape");
    const welcome = chat(page);
    const flat = await sizeOf(welcome);
    const { x = 0, y = 0 } = (await welcome.boundingBox()) ?? {};
    const finger = await page.context().newCDPSession(page);
    const touchPoints = [{ x: x + 40, y: y + 20 }];
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
    expect(await sizeOf(welcome)).toBeLessThan(flat);
    await finger.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    expect(await sizeOf(welcome)).toBe(flat);
  });
});

test.describe("on the home page", () => {
  const all = (page: Page): Locator[] =>
    EACH_LOOK.map((look) => page.getByRole("button", { name: nameOf(look), exact: true }));

  test("all looks stand beside each other, also on a small phone", async ({ isMobile, open }) => {
    const page = await open(null, "/");
    for (const width of isMobile ? [390, 360] : [1280, 900]) {
      await page.setViewportSize({ width, height: 640 });
      await standInARow(page, ...all(page));
    }
    // This computer can have wider letters than any phone. Then one gets to the last of them all the same
    await page.setViewportSize({ width: 320, height: 640 });
    for (const look of EACH_LOOK) await choose(page, look);
  });

  test("a note stands above them, and no line of the page lies below them at its end", async ({
    open,
    server,
  }) => {
    const page = await open("user", "/");
    const [bones] = all(page);
    const looks = page.getByRole("list", { name: "Each look" });
    const end = main(page).getByText("MIT licensed", { exact: false });
    await end.scrollIntoViewIfNeeded();
    await page.mouse.move(600, 300);
    await page.mouse.wheel(0, 5_000);
    const bottomOf = async (what: Locator): Promise<number> => {
      const { y = 0, height = 0 } = (await what.boundingBox()) ?? {};
      return y + height;
    };
    await expect
      .poll(async () => (await bottomOf(end)) < ((await looks.boundingBox())?.y ?? 0))
      .toBe(true);
    await server.stop();
    const note = page.getByText("Reconnecting…");
    await expect(note).toBeVisible();
    expect(await bottomOf(note)).toBeLessThan((await bones?.boundingBox())?.y ?? 0);
    await server.start();
    await expect(note).toBeHidden();
  });
});
