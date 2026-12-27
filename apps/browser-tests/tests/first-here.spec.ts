// What one sees of the experimental app's pages before their script has come. The build writes that
// into their HTML, and the script takes it over.

import type { Locator, Page } from "playwright/test";
import { type App, STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { places } from "../pages-steps.js";
import { main, openMine, staysPut, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

/** One that nobody has, but its page is there before it can know that. */
const CHAT = "/chats/cm0000000000000000000000";
/**
 * Each of its own pages, and its title, or the field that one finds there. A browser may put letters on
 * whole pixels, and the engine never does. So where small words stand between two, so many pixels are a
 * little lighter or darker.
 */
const PAGES = [
  ["/", "quickdraw", 400],
  ["/chats", "Your Chats", 40],
  [CHAT, "Type a message...", 40],
  ["/auth/login", "Welcome", 40],
  // ── quickdraw-game:start ──
  ["/scores", "High Scores", 40],
  // ── quickdraw-game:end ──
] as const;

/** What a page writes down about itself while it loads. */
interface Seen {
  /** Colors that were on their way to where they belong. */
  readonly glides: string[];
  /** Whether one saw the logo, and whether that was gone again after that. */
  hasLogo: boolean;
  hasLost: boolean;
}
async function watchLoads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: Seen = { glides: [], hasLogo: false, hasLost: false };
    Object.assign(globalThis, { seen });
    document.addEventListener("transitionrun", ({ propertyName }) =>
      seen.glides.push(propertyName),
    );
    const look = (): void => {
      const logo = document.querySelector<HTMLImageElement>("#page img");
      const isDrawn = logo?.closest('[data-picture="there"]') !== null;
      const isSeen = logo?.checkVisibility() === true && logo.complete;
      const isThere = isSeen && (isDrawn || getComputedStyle(logo).opacity === "1");
      seen.hasLost ||= seen.hasLogo && !isThere;
      seen.hasLogo ||= isThere;
      requestAnimationFrame(look);
    };
    look();
  });
}
const seenOn = (page: Page): Promise<unknown> =>
  // oxlint-disable-next-line project/by-role-and-name -- what comes and goes within a few frames
  page.evaluate(() => Reflect.get(globalThis, "seen") as unknown);

/** Opens a page whose server says nothing, so it only knows what it brings along. */
async function openSilent(page: Page, app: App, path: string): Promise<void> {
  // However long this takes on a busy computer, nothing says so
  await page.addInitScript(() => {
    const later = globalThis.setTimeout.bind(globalThis);
    const soon = (what: () => void, wait = 0) => (wait < 2000 ? later(what, wait) : 0);
    Object.assign(globalThis, { setTimeout: soon });
  });
  await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
  await page.route(/\/auth\/providers/u, () => undefined);
  await page.goto(addressOf(app, path), { waitUntil: "commit" });
}
/** What waits for `held` goes on when somebody says so. */
function gate(): { readonly held: Promise<void>; readonly letGo: () => void } {
  const line = { letGo: (): void => undefined };
  const held = new Promise<void>((go) => {
    line.letGo = go;
  });
  return {
    held,
    letGo: () => {
      line.letGo();
    },
  };
}
/** What the build has written has a mark, until the script takes it over or writes the page itself. */
const drawnBy = (page: Page, by: "the build" | "the script"): Locator =>
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  page.locator(by === "the build" ? ".qd[data-in]" : ".qd:not([data-in])");
const isTaken = (page: Page): Promise<void> => expect(drawnBy(page, "the script")).toHaveCount(1);
/** No script of this page comes until somebody calls `letGo`, and then that waits until it has the page. */
async function holdScripts(page: Page): Promise<{ readonly letGo: () => Promise<void> }> {
  const { held, letGo } = gate();
  await page.route(/\/experimental\/.+\.js/u, async (route) => {
    await held;
    await route.continue();
  });
  return {
    letGo: async () => {
      await expect(drawnBy(page, "the build")).toHaveCount(1);
      letGo();
      await isTaken(page);
    },
  };
}
/** The color of the bar that a phone's browser has, by day and at night. */
const barsOf = (page: Page): Promise<(string | null)[]> =>
  page
    // oxlint-disable-next-line project/by-role-and-name -- only the browser reads it
    .locator('meta[name="theme-color"]')
    .evaluateAll((all) => all.map((one) => one.getAttribute("content")));

/** Looks at a page. What comes back says whether it's still the same, but for a few pixels. */
async function lookAt(page: Page, name: string, most: number): Promise<() => Promise<void>> {
  const title = page.getByRole("heading", { name, exact: true });
  const isThere = expect(title.or(page.getByRole("textbox", { name, exact: true })));
  const all = async () => ({
    ...{ name: await page.title(), bars: await barsOf(page), places: await places(page) },
  });
  await isThere.toBeVisible();
  const before = await all();
  await page.screenshot({ path: test.info().snapshotPath("before.png") });
  return async () => {
    await isThere.toBeVisible();
    expect(await all()).toEqual(before);
    await expect(page).toHaveScreenshot("before.png", { maxDiffPixels: most });
  };
}

for (const [path, name, most] of PAGES) {
  test(`${path} is there without its script, and is the same with it`, async ({
    app,
    context,
    isMobile,
  }) => {
    const page = await context.newPage();
    // Both have to be right, and neither depends on how wide the window is
    await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
    await watchLoads(page);
    const { letGo } = await holdScripts(page);
    await openSilent(page, app, path);
    const isAsBefore = await lookAt(page, name, most);
    await letGo();
    await isAsBefore();
    // Nor did anything glide, or go away for a moment
    const hasLogo = path !== "/auth/login";
    expect(await seenOn(page)).toEqual({ glides: [], hasLogo, hasLost: false });
    // With a question behind its address, the script writes the page itself
    await openSilent(page, app, `${path}?anew`);
    await isTaken(page);
    await isAsBefore();
  });
}

test("somebody who has chosen another ink never sees the usual one", async ({ app, context }) => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("quickdraw-ink", "blue");
  });
  const { letGo } = await holdScripts(page);
  await openSilent(page, app, "/chats");
  const isAsBefore = await lookAt(page, "Your Chats", 40);
  await letGo();
  await isAsBefore();
});

test("during a deploy, a script from another build writes the page itself", async ({
  app,
  context,
}) => {
  const page = await context.newPage();
  await openSilent(page, app, "/chats");
  await isTaken(page);
  const isAsBefore = await lookAt(page, "Your Chats", 40);
  // As if it had been written for other words, and with other sizes
  await page.route(/\/experimental\/chats$/u, async (route) => {
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/data-built="\w+"/u, 'data-built="older"')
      .replaceAll("New Chat", "New")
      .replaceAll("44px", "60px");
    await route.fulfill({ response, body: html });
  });
  const { letGo } = await holdScripts(page);
  await openSilent(page, app, "/chats");
  await expect(main(page).getByRole("button", { name: "New", exact: true })).toBeVisible();
  await letGo();
  await isAsBefore();
});

test.describe("in a window that gets another width", () => {
  const [desk, small, phone] = [
    { width: 1280, height: 800 },
    { width: 800, height: 800 },
    { width: 390, height: 844 },
  ];
  /** How high everything is that one can press. */
  async function heights(page: Page): Promise<(number | undefined)[]> {
    const all = page.getByRole("button").or(page.getByRole("link"));
    return Promise.all((await all.all()).map(async (one) => (await one.boundingBox())?.height));
  }

  test("it's the page for that one, once the script is there", async ({
    app,
    context,
    isMobile,
  }) => {
    const [here, there] = isMobile ? [phone, desk] : [desk, small];
    const page = await context.newPage();
    await page.setViewportSize(there);
    await openSilent(page, app, "/chats");
    await isTaken(page);
    const isAsBefore = await lookAt(page, "Your Chats", 40);
    await page.setViewportSize(here);
    await openSilent(page, app, "/chats");
    await isTaken(page);
    await page.setViewportSize(there);
    await isAsBefore();
  });

  test("it keeps its look until then", async ({ app, context, isMobile }) => {
    const [here, there] = isMobile ? [phone, desk] : [desk, small];
    const page = await context.newPage();
    const { letGo } = await holdScripts(page);
    await page.setViewportSize(here);
    await openSilent(page, app, "/chats");
    const before = await heights(page);
    await page.setViewportSize(there);
    expect(await heights(page)).toEqual(before);
    await letGo();
    const isAsNow = await lookAt(page, "Your Chats", 40);
    await openSilent(page, app, "/chats");
    await isTaken(page);
    await isAsNow();
  });
});

test.describe("the menu on a desk, for somebody who is signed in", () => {
  test.skip(({ isMobile }) => isMobile, "on a phone, it's closed");
  /** The page of all chats has the same names, and that comes behind the menu. */
  const inMenu = (page: Page, name: string): Locator =>
    page.getByRole("group", { name: "Menu" }).getByRole("link", { name, exact: true });

  test("nobody reads that they have to sign in before it's known", async ({ app, open }) => {
    const page = await open("user", "/nowhere");
    const { letGo } = await holdScripts(page);
    await page.goto(addressOf(app, "/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Home")).toBeVisible();
    const [me, signIn] = [
      page.getByRole("button", { name: "Demo User" }),
      page.getByRole("link", { name: "Sign In" }),
    ];
    expect(await signIn.isVisible()).toBe(false);
    await letGo();
    while (!(await me.isVisible())) expect(await signIn.isVisible()).toBe(false);
  });

  test("it stands still from the first picture on, once they have been here", async ({
    app,
    open,
  }) => {
    const page = await open("user", "/");
    const [chat, below] = [inMenu(page, "Welcome 👋"), inMenu(page, "Lab")];
    await expect(chat).toBeVisible();
    const at = await topOf(below);
    const { letGo } = await holdScripts(page);
    await page.goto(addressOf(app, "/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Chats")).toBeVisible();
    await expect(chat).toBeHidden();
    expect(await topOf(below)).toBe(at);
    await staysPut(below, async () => {
      await letGo();
      await expect(chat).toBeVisible();
    });
  });

  test("whoever has signed out leaves nothing of that behind", async ({ app, open }) => {
    const page = await open("user", "/");
    await expect(inMenu(page, "Welcome 👋")).toBeVisible();
    await openMine(page, "Demo User");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();
    await holdScripts(page);
    await page.goto(addressOf(app, "/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Home")).toBeVisible();
    await expect(inMenu(page, "Chats")).toBeHidden();
  });
});

test("a browser that keeps nothing promises no chats", async ({ app, context }) => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    const localStorage = {
      get: (): never => {
        throw new DOMException("The user denied permission to access it.", "SecurityError");
      },
    };
    Object.defineProperties(globalThis, { localStorage });
  });
  await holdScripts(page);
  await openSilent(page, app, "/chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chats", exact: true })).toBeHidden();
});

/** Opens a page. Its own code, which has these words in it, only comes once the server has said this. */
async function openLate(page: Page, address: string, words: string, said: string): Promise<void> {
  const { held, letGo } = gate();
  await page.route(/\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(words)) await held;
    await route.fulfill({ response });
  });
  const socket = page.waitForEvent("websocket");
  await page.goto(address, { waitUntil: "commit" });
  const server = await socket;
  await server.waitForEvent("framereceived", ({ payload }) => payload.toString().includes(said));
  letGo();
}
test("what the server says before the page's own code is there stands on it then", async ({
  app,
  open,
}) => {
  const mine = await open("user", "/nowhere");
  await openLate(mine, addressOf(app, "/"), "Zero to realtime", "Demo User");
  await openMine(mine, "Demo User");
  const nobodys = await open(null, "/chats");
  const isAsBefore = await lookAt(nobodys, "Sign In Required", 40);
  await openLate(nobodys, addressOf(app, "/chats"), "Create New Chat", '"userId":null');
  await isAsBefore();
});

test("whoever has scrolled before the script has come stays there", async ({ app, context }) => {
  const page = await context.newPage();
  const { letGo } = await holdScripts(page);
  await openSilent(page, app, "/");
  const title = "Zero to realtime in four commands";
  await page.getByRole("heading", { name: title }).scrollIntoViewIfNeeded();
  const isAsBefore = await lookAt(page, title, 400);
  await letGo();
  await isAsBefore();
});

test("whoever comes back is where they were from the first picture on", async ({ open }) => {
  const page = await open("user", "/");
  const title = page.getByRole("heading", { name: "Zero to realtime in four commands" });
  await title.scrollIntoViewIfNeeded();
  const before = await topOf(title);
  await page.goto(addressOf(STANDARD, "/"));
  const { letGo } = await holdScripts(page);
  await page.goBack({ waitUntil: "commit" });
  await expect(title).toBeVisible();
  expect(Math.abs((await topOf(title)) - before)).toBeLessThan(1);
  await staysPut(title, letGo);
});

test("nothing moves when the script comes, and then the page works", async ({ app, context }) => {
  const page = await context.newPage();
  const { letGo } = await holdScripts(page);
  await openSilent(page, app, "/chats");
  const title = page.getByRole("heading", { name: "Your Chats" });
  await expect(title).toBeVisible();
  await staysPut(title, letGo);
  await main(page).getByRole("button", { name: "New Chat" }).click();
  await expect(page.getByRole("dialog", { name: "Create New Chat" })).toBeVisible();
});

test("its links lead on before the script has come, also those of a chat", async ({
  app,
  context,
}) => {
  const page = await context.newPage();
  await holdScripts(page);
  await openSilent(page, app, CHAT);
  await expect(page).toHaveTitle("Chat");
  const standard = page.getByRole("link", { name: "Open in the standard app" });
  await expect(standard).toHaveAttribute("href", CHAT);
  await openSilent(page, app, "/");
  await standard.click();
  await expect(page).toHaveURL(addressOf(STANDARD, "/"));
});

test("what somebody has typed before the script has come isn't lost", async ({
  app,
  demo,
  open,
}) => {
  const page = await open("user", "/nowhere");
  const { letGo } = await holdScripts(page);
  await page.goto(addressOf(app, `/chats/${demo.chatId}`), { waitUntil: "commit" });
  const field = page.getByRole("textbox", { name: "Message" });
  await field.pressSequentially("I was quicker");
  await letGo();
  await expect(field).toHaveValue("I was quicker");
  await expect(field).toBeFocused();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("I was quicker")).toBeVisible();
  await expect(field).toHaveValue("");
});

test("what somebody has pressed before the script has come happens then", async ({ app, open }) => {
  const page = await open("user", "/nowhere");
  const { letGo } = await holdScripts(page);
  await page.goto(addressOf(app, "/chats"), { waitUntil: "commit" });
  await page.getByRole("button", { name: "Chats", exact: true }).click();
  await page.getByRole("button", { name: "New Chat" }).click();
  const dialog = page.getByRole("dialog", { name: "Create New Chat" });
  await expect(dialog).toBeHidden();
  await letGo();
  await expect(dialog).toBeVisible();
  await page.keyboard.type("Weekend");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
});
