// The pages that the quickdraw-ui app draws in one frame. One goes from one to the next without
// loading anything, so whatever a browser would do by itself has to be right here, too.

import type { Locator, Page } from "playwright/test";
import { standInARow } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import {
  // ── quickdraw-game:start ──
  holdCode,
  isOfWebServer,
  // ── quickdraw-game:end ──
  isTaken,
  leave,
  mainTitles,
  openSilent,
  pictureOf,
  places,
  tookLong,
} from "../pages-steps.js";
import { main, menu, openMine, tabTo, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has these");

/** The page to which "Chats" in the menu leads, by its title. */
const yourChats = (page: Page): Locator => page.getByRole("heading", { name: "Your Chats" });
/** Counts how often a page has been loaded, from now on. */
function countLoads(page: Page): { readonly times: number } {
  const loads = { times: 0 };
  page.on("domcontentloaded", () => {
    loads.times += 1;
  });
  return loads;
}
/** Something on the home page that has no name of the app in it, which a fork changes. */
const homePage = (page: Page): Locator =>
  page.getByRole("heading", { name: "Everything wired, nothing hidden" });

test.describe("from page to page", () => {
  test("without loading, there and back, with the title in the tab", async ({ open }) => {
    const page = await open("user", "/nowhere");
    await expect(page).toHaveTitle("Not Found");
    const loads = countLoads(page);
    await menu(page, "Chats");
    await expect(yourChats(page)).toBeVisible();
    await expect(page).toHaveURL(addressOf("/chats"));
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    await expect(page).toHaveTitle("Not Found");
    await page.goForward();
    await expect(yourChats(page)).toBeVisible();
    await expect(page).toHaveURL(addressOf("/chats"));
    await menu(page, "Home");
    await expect(homePage(page)).toBeVisible();
    await expect(page).toHaveURL(addressOf("/"));
    expect(loads.times).toBe(0);
    // The boards and the lab are documents of their own
    for (const [name, there] of [
      ["Boards", page.getByRole("heading", { name: "Boards" })],
      ["Lab", page.getByRole("heading", { name: "Sidebar" })],
    ] as const) {
      await menu(page, name);
      await expect(there).toBeVisible();
      await page.goBack();
      await expect(homePage(page)).toBeVisible();
    }
  });

  test("what a phone shares is the page that's there, and not the one that was loaded", async ({
    open,
  }) => {
    const page = await open("user", "/?from=mail");
    // oxlint-disable-next-line project/by-role-and-name -- only the browser reads it
    const shared = page.locator('link[rel="canonical"]');
    await expect(shared).toHaveAttribute("href", "/");
    await menu(page, "Chats");
    await expect(yourChats(page)).toBeVisible();
    await expect(shared).toHaveAttribute("href", "/chats");
  });

  test("Ctrl and the middle button open another tab, as everywhere", async ({ isMobile, open }) => {
    test.skip(isMobile, "a phone has neither");
    const page = await open("user", "/nowhere");
    const link = page.getByRole("link", { name: "Chats", exact: true });
    for (const how of [{ modifiers: ["ControlOrMeta" as const] }, { button: "middle" as const }]) {
      const opened = page.context().waitForEvent("page");
      await link.click(how);
      const tab = await opened;
      await expect(yourChats(tab)).toBeVisible();
      await tab.close();
    }
    await expect(page).toHaveTitle("Not Found");
  });

  test("whoever uses the keyboard begins at the title, and finds the link again", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "the menu of a phone is closed by then");
    const page = await open("user", "/nowhere");
    // So low that the menu is longer
    await page.setViewportSize({ width: 1280, height: 220 });
    const [home, chats] = [
      page.getByRole("link", { name: "Home", exact: true }),
      page.getByRole("link", { name: "Chats", exact: true }),
    ];
    const atFirst = await topOf(home);
    await tabTo(page, chats);
    const scrolled = await topOf(home);
    expect(scrolled).toBeLessThan(atFirst);
    await page.keyboard.press("Enter");
    await expect(yourChats(page)).toBeFocused();
    expect(await topOf(home)).toBe(scrolled);
    await page.goBack();
    await expect(chats).toBeFocused();
    expect(await topOf(home)).toBe(scrolled);
  });
});

test("each page has exactly one main title, for whoever listens to it", async ({ demo, open }) => {
  const mine = await open("user", "/nowhere");
  const isCalled = (page: Page, name: unknown): Promise<void> =>
    expect.poll(() => mainTitles(page)).toEqual([name]);
  for (const [path, name] of [
    ["/", expect.any(String)],
    ["/chats", "Your Chats"],
    [`/chats/${demo.chatId}`, "Welcome 👋"],
    ["/profile", "Profile"],
    ["/account", "Account Settings"],
    // ── quickdraw-game:start ──
    ["/scores", "High Scores"],
    // ── quickdraw-game:end ──
    ["/board", "Boards"],
    ["/nowhere", "Not Found"],
  ] as const) {
    await mine.goto(addressOf(path));
    await isCalled(mine, name);
  }
  // And the page that runs hands it on
  await menu(mine, "Chats");
  await isCalled(mine, "Your Chats");
  const nobodys = await open(null, "/chats");
  await isCalled(nobodys, "Sign In Required");
  await nobodys.goto(addressOf("/auth/login"));
  await isCalled(nobodys, "Welcome");
});

test("on a small phone, nothing in the bar lies over anything else, however wide its letters are", async ({
  isMobile,
  open,
  rows,
}) => {
  test.skip(!isMobile, "on a desk there's more room");
  const name = "Weekend trip to the mountains with everybody";
  const chat = await rows.chat(name, { user: "Read" });
  const page = await open("user", "/nowhere");
  // Wider than on any phone, whichever font this computer has. Each element needs it, because a
  // button takes over nothing of that from the page
  await page.addInitScript(() => {
    const wider = new CSSStyleSheet();
    wider.replaceSync("* { letter-spacing: 1px !important }");
    document.adoptedStyleSheets = [wider];
  });
  const button = (says: string): Locator => page.getByRole("button", { name: says, exact: true });
  const [standard, named] = [
    button("Standard app"),
    page.getByRole("banner").getByRole("heading", { name }),
  ];
  for (const [path, title, ...others] of [
    ["/account", button("Account"), standard],
    // ── quickdraw-game:start ──
    // No other page has such a long name
    ["/scores", button("High Scores"), standard],
    // ── quickdraw-game:end ──
    [`/chats/${chat}`, named, standard, button("Details")],
  ] as const) {
    await page.goto(addressOf(path));
    await expect(title).toHaveCSS("letter-spacing", "1px");
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 640 });
      await standInARow(page, button("Open menu"), title, ...others);
    }
  }
});

test("on the home page, all cards are equally wide, also those in a row that isn't full", async ({
  isMobile,
  open,
}) => {
  test.skip(isMobile, "a phone has them below each other");
  const page = await open("user", "/");
  const cards = main(page).getByRole("button").filter({ hasText: "View the code" });
  // Two in a row, and then three. The template's nine cards fill each row of three, and a new
  // app has fewer
  for (const [width, across] of [
    [1000, 2],
    [1280, 3],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(async () => {
      const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()));
      const [widths, lefts] = [boxes.map((box) => box?.width), boxes.map((box) => box?.x)].map(
        (all) => new Set(all.map((one) => Math.round(one ?? 0))),
      );
      expect([widths?.size, lefts?.size]).toEqual([1, across]);
    }).toPass();
  }
});

test.describe("the frame", () => {
  test("leads back to the page after signing in, and has the latest chats", async ({ open }) => {
    const page = await open(null, "/nowhere/at-all");
    await menu(page, "Sign In");
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo Moderator" }).click();
    await expect(page).toHaveURL(addressOf("/nowhere/at-all"));
    await menu(page, "Welcome 👋");
    await expect(page).toHaveTitle("Welcome 👋");
  });

  test("signs out, or says why not", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const server = { isBusy: true };
    await page.route(/\/auth\/logout$/u, (route) => {
      const json = { error: { code: "RATE_LIMITED", message: "Too many" } };
      return server.isBusy ? route.fulfill({ status: 429, json }) : route.continue();
    });
    await openMine(page, "Demo User");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page.getByText(/^Not signed out: /u)).toBeVisible();
    server.isBusy = false;
    await openMine(page, "Demo User");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(addressOf("/"));
    await menu(page, "Sign In");
    await expect(page).toHaveURL(addressOf("/auth/login"));
  });

  test("the other pages open below the name of this one, and Escape closes them", async ({
    open,
  }) => {
    const page = await open(null, "/chats");
    const here = page.getByRole("button", { name: "Chats" });
    await here.click();
    const others = page.getByRole("list", { name: "Other page" });
    await expect(others.getByRole("link", { name: "Home" })).toBeVisible();
    expect(await topOf(others)).toBeGreaterThan(await topOf(here));
    await page.keyboard.press("Escape");
    await expect(others).toBeHidden();
  });

  test("what is about oneself opens above one's name, and Escape leaves that there", async ({
    open,
  }) => {
    const page = await open("user", "/nowhere");
    const opened = await openMine(page, "Demo User");
    const mine = page.getByRole("button", { name: "Demo User" });
    await expect(opened).toBeVisible();
    expect(await topOf(opened)).toBeLessThan(await topOf(mine));
    await page.keyboard.press("Escape");
    await expect(opened).toBeHidden();
    // On a phone, it's in the sidebar, and that lies over the page
    await expect(mine).toBeVisible();
    await openMine(page, "Demo User");
    await expect(opened).toBeVisible();
  });

  test("one sees nothing of the sidebar through the menu about oneself", async ({
    open,
    rows,
    viewport,
  }) => {
    const pictures = new Set<string>();
    for (const [who, name] of [
      ["moderator", "Demo Moderator"],
      ["user", "Demo User"],
    ] as const) {
      for (const day of ["Friday", "Saturday", "Sunday"]) {
        await rows.chat(`${day} of the ${who}`, { [who]: "Read" });
      }
      const page = await open(who, "/nowhere");
      // So low that it lies over the latest chats, and these two have different ones
      await page.setViewportSize({ width: viewport?.width ?? 1280, height: 420 });
      pictures.add(await pictureOf(await openMine(page, name)));
    }
    expect(pictures.size).toBe(1);
  });
});

test.describe("the frame, when the server isn't as it should be", () => {
  test("offers to load again when the page is too old for the server, and that didn't help by itself", async ({
    isMobile,
    open,
  }) => {
    const page = await open("user", "/nowhere");
    await leave(page);
    const server = { isNewer: true };
    // What a server says to a page from before an update, in the words of Socket.IO
    const data = { code: "PROTOCOL_MISMATCH", expected: 99, received: 1 };
    const session = { sid: "any", upgrades: [], pingInterval: 25_000, pingTimeout: 20_000 };
    await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
      if (!server.isNewer) {
        socket.connectToServer();
        return;
      }
      socket.onMessage((message) => {
        if (message.toString().startsWith("40")) {
          socket.send(`44${JSON.stringify({ message: "too old", data })}`);
        }
      });
      socket.send(`0${JSON.stringify(session)}`);
    });
    const loads = countLoads(page);
    await page.goto(addressOf("/nowhere"));
    await expect.poll(() => loads.times).toBe(2);
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByText("There's a new version of this page.")).toBeVisible();
    server.isNewer = false;
    await page.getByRole("button", { name: "Load again" }).click();
    await openMine(page, "Demo User");
    expect(loads.times).toBe(3);
  });

  test("says when a server takes long to wake up", async ({ isMobile, open }) => {
    const page = await open(null, "/");
    await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
    await page.goto(addressOf("/nowhere"));
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByText(/^Warming up the server/u)).toBeVisible();
  });

  for (const path of ["/chats", "/chats/cm0000000000000000000000", "/profile"]) {
    test(`says so on ${path} itself, and nothing moves for that`, async ({ open }) => {
      const page = await open("user", "/nowhere");
      await leave(page);
      await openSilent(page, path);
      await isTaken(page);
      const words = main(page).getByText(/^Warming up the server/u);
      await expect(words).toBeHidden();
      const before = await places(page);
      await tookLong(page);
      await expect(words).toBeInViewport({ ratio: 1 });
      // All that was there is where it was. On a desk, the sidebar says it as well
      expect(await places(page)).toEqual(expect.arrayContaining(before));
    });
  }
  // ── quickdraw-game:start ──

  test("says so below the high scores, where there's room for it", async ({ isMobile, open }) => {
    const page = await open(null, "/");
    await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
    await page.goto(addressOf("/scores"));
    const title = main(page).getByRole("heading", { name: "High Scores" });
    const inOneLine = (await title.boundingBox())?.height;
    await expect(main(page).getByText(/^Warming up the server/u)).toBeVisible();
    expect((await title.boundingBox())?.height).toBe(inOneLine);
    // The longest title in the bar has room there, too, also on a small phone
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    await standInARow(
      page,
      page.getByRole("button", { name: "High Scores" }),
      page.getByRole("button", { name: "Standard app" }),
      // On a phone, that's in the menu
      ...(isMobile ? [] : [page.getByRole("link", { name: "GitHub" })]),
    );
  });
  // ── quickdraw-game:end ──
});

test.describe("what the browser has kept", () => {
  /** Some browsers throw when a page only asks for it. */
  const NOTHING = `for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(window, name, { get: () => { throw new Error("nothing is kept"); } });
  }`;

  for (const [what, content] of [
    ["is nothing at all", NOTHING],
    ["are no words of ours", 'sessionStorage.setItem("quickdraw-places", "no place");'],
  ] as const) {
    test(`${what}, and the pages are there`, async ({ open }) => {
      const page = await open("user", "/nowhere");
      await page.addInitScript({ content });
      await page.reload();
      await menu(page, "Chats");
      await expect(page).toHaveURL(addressOf("/chats"));
      await expect(yourChats(page)).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    });
  }

  test("is nothing at all, and one can sign in", async ({ open }) => {
    const page = await open(null, "/nowhere");
    await page.addInitScript({ content: NOTHING });
    await page.reload();
    await menu(page, "Sign In");
    await expect(page).toHaveURL(/\/auth\/login$/u);
  });
});

// ── quickdraw-game:start ──
test.describe("High Scores", () => {
  test("is live, also after a deploy", async ({ api, open, rows }) => {
    await rows.scores({ user: 40 });
    const page = await open("user", "/scores");
    const runs = page.getByRole("list", { name: "Run" }).getByRole("listitem");
    await expect(runs).toHaveText([/^1.*Demo User.*You.*40$/u]);
    await rows.scores({ admin: 90 });
    await expect(runs).toHaveText([/^1.*Demo Admin.*90$/u, /^2.*Demo User.*You.*40$/u]);
    await api.stop();
    await expect(page.getByText("Reconnecting…")).toBeVisible();
    await rows.scores({ user: 120 });
    await api.start();
    await expect(runs).toHaveText([/^1.*Demo User.*120$/u, /^2.*Demo Admin.*90$/u]);
    await expect(page.getByText("Reconnecting…")).toBeHidden();
  });

  test("one sees nothing of the list through the menu over it", async ({ open, rows }) => {
    const page = await open("user", "/scores");
    await page.getByRole("button", { name: "High Scores" }).click();
    const others = page.getByRole("list", { name: "Other page" });
    const game = others.getByRole("link", { name: "Game" });
    const before = await pictureOf(game);
    await rows.scores({}, 9);
    await expect(page.getByRole("list", { name: "Run" }).getByRole("listitem")).toHaveCount(9);
    expect((await pictureOf(game)) === before, "it looks as before").toBe(true);
  });

  test("says when nobody has played, and when it doesn't load", async ({ api, open }) => {
    const page = await open(null, "/scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    api.refuseNext("getHighScores");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Couldn't load the high scores" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
  });

  test("is where one left it, through ten pages and back", async ({ open, rows, viewport }) => {
    await rows.scores({}, 25);
    const page = await open("user", "/scores");
    const runner = page.getByRole("listitem").getByText("Runner 15", { exact: true });
    const atFirst = await topOf(runner);
    await page.mouse.move((viewport?.width ?? 0) * 0.7, 400);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => topOf(runner)).toBe(atFirst - 300);

    const way = [
      ...(["Chats", "Home", "High Scores", "Chats", "High Scores"] as const),
      ...(["Home", "Chats", "High Scores", "Home", "Chats"] as const),
    ];
    const paths = { Home: "/", Chats: "/chats", "High Scores": "/scores" };
    const pathOf = (name: keyof typeof paths = "High Scores"): string => paths[name];
    for (const name of way) {
      await menu(page, name);
      await expect(page).toHaveURL(addressOf(pathOf(name)));
      if (name === "High Scores") await expect.poll(() => topOf(runner)).toBe(atFirst);
    }
    for (let number = way.length - 1; number >= 0; number -= 1) {
      await page.goBack();
      await expect(page).toHaveURL(addressOf(pathOf(way[number - 1])));
      if (way[number - 1] === "High Scores") await expect.poll(() => topOf(runner)).toBe(atFirst);
    }
    await expect.poll(() => topOf(runner)).toBe(atFirst - 300);
    // Somebody runs past all of them meanwhile, and then the page is loaded again
    await rows.scores({ admin: 2000 });
    await expect(page.getByRole("listitem").getByText("Demo Admin")).toBeAttached();
    await expect.poll(() => topOf(runner)).toBe(atFirst - 300);
    await page.reload();
    await expect.poll(() => topOf(runner)).toBe(atFirst - 300);
  });
});

/** What this page has of its own comes last, when the script that all of them share runs already. */
async function filesOf(page: Page): Promise<ReadonlySet<string>> {
  const files = new Set<string>();
  page.on("request", (request) => files.add(request.url()));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  page.removeAllListeners("request");
  return files;
}

test.describe("a page whose code is still on its way", () => {
  test("the last press counts, however long this page takes to come", async ({ open }) => {
    const page = await open("user", "/nowhere");
    await menu(page, "Home");
    await expect(homePage(page)).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const code = await holdCode(page);
    await menu(page, "High Scores");
    await code.isAsked();
    // Its code is there already
    await menu(page, "Home");
    await expect(page).toHaveURL(addressOf("/"));
    code.letGo();
    await menu(page, "Chats");
    await expect(yourChats(page)).toBeVisible();
    await page.goBack();
    // High Scores has come by now, and nobody has been there
    await expect(page).toHaveURL(addressOf("/"));
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  });

  test("after a deploy it has other files, so it's loaded for real", async ({ open }) => {
    const page = await open("user", "/nowhere");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const loads = countLoads(page);
    const old = { isGone: true };
    await page.route(/\/_ui\/chunks\//u, (route) =>
      old.isGone ? route.fulfill({ status: 404, body: "Not Found" }) : route.continue(),
    );
    page.once("framenavigated", () => {
      old.isGone = false;
    });
    await menu(page, "High Scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    await expect(page).toHaveURL(addressOf("/scores"));
    expect(loads.times).toBe(1);
  });

  test("opened during a deploy, it gets well by itself", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const shared = await filesOf(page);
    const server = { isWhole: false };
    await page.route(/\/_ui\/chunks\//u, (route) =>
      server.isWhole || shared.has(route.request().url())
        ? route.continue()
        : route.fulfill({ status: 502, body: "Bad gateway" }),
    );
    await page.goto(addressOf("/scores"));
    // It's there already, and has no script yet
    await expect(page.getByRole("heading", { name: "High Scores" })).toBeVisible();
    await expect(page.getByText("No scores yet — go play!")).toBeHidden();
    server.isWhole = true;
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
  });

  test("while the web server is away, the page before it stays", async ({ open }) => {
    const page = await open("user", "/nowhere");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const server = { isAway: true };
    await page.route(isOfWebServer, (route) =>
      server.isAway ? route.abort("connectionrefused") : route.continue(),
    );
    await menu(page, "High Scores");
    await expect(page.getByText("Reconnecting…")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    server.isAway = false;
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    await expect(page).toHaveURL(addressOf("/scores"));
  });
});

test("a page with a mistake in its code says so, and isn't loaded again and again", async ({
  open,
}) => {
  const mistake = "Somebody has made a mistake";
  const page = await open("user", "/nowhere", mistake);
  const shared = await filesOf(page);
  await page.route(/\/_ui\/chunks\//u, (route) => {
    const body = `throw new Error(${JSON.stringify(mistake)})`;
    return shared.has(route.request().url())
      ? route.continue()
      : route.fulfill({ contentType: "text/javascript", body });
  });
  const loads = countLoads(page);
  await menu(page, "High Scores");
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  await page.goto(addressOf("/scores"));
  await expect(page.getByText("This page didn't start.")).toBeVisible();
  // A page that lacks a file comes again every two seconds
  const from = Date.now();
  await expect(() => {
    expect(Date.now() - from).toBeGreaterThan(3_000);
  }).toPass();
  expect(loads.times).toBe(1);
});
// ── quickdraw-game:end ──
