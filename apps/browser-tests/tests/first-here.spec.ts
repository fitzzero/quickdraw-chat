// What one sees of the experimental app's pages before their script has come. The build writes that
// into their HTML, and the script takes it over.

import type { Page } from "playwright/test";
import { type App, STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { places } from "../pages-steps.js";
import { main, openMine, staysPut } from "../steps.js";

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
/** Until somebody says so, no script of this page comes. */
async function holdScripts(page: Page): Promise<{ readonly letGo: () => void }> {
  const { held, letGo } = gate();
  await page.route(/\/experimental\/.+\.js/u, async (route) => {
    await held;
    await route.continue();
  });
  return { letGo };
}
/** Waits until the script has it: what the build has written has a mark until then. */
const isTaken = (page: Page): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  expect(page.locator("#page > [data-in]")).toHaveCount(0);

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
    const { letGo } = await holdScripts(page);
    await openSilent(page, app, path);
    const isAsBefore = await lookAt(page, name, most);
    letGo();
    await isTaken(page);
    await isAsBefore();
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
  letGo();
  await isTaken(page);
  await isAsBefore();
});

test("and after that it's right in any other window", async ({ app, context, isMobile }) => {
  const [desk, phone] = [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ];
  const [here, there] = isMobile ? [phone, desk] : [desk, phone];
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

test("nobody reads that they have to sign in before it's known", async ({
  app,
  isMobile,
  open,
}) => {
  test.skip(isMobile, "there, that's in the closed menu");
  const page = await open("user", "/nowhere");
  const { letGo } = await holdScripts(page);
  await page.goto(addressOf(app, "/chats"), { waitUntil: "commit" });
  await expect(page.getByRole("link", { name: "Home" })).toBeVisible();
  letGo();
  const me = page.getByRole("button", { name: "Demo User" });
  while (!(await me.isVisible()))
    await expect(page.getByRole("link", { name: "Sign In" })).toBeHidden();
});

test("what the server says before the page's own code is there stands on it then", async ({
  app,
  open,
}) => {
  const page = await open("user", "/nowhere");
  const { held, letGo } = gate();
  await page.route(/\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("Zero to realtime")) await held;
    await route.fulfill({ response });
  });
  const socket = page.waitForEvent("websocket");
  await page.goto(addressOf(app, "/"), { waitUntil: "commit" });
  await (
    await socket
  ).waitForEvent("framereceived", (frame) => frame.payload.toString().includes("Demo User"));
  letGo();
  await openMine(page, "Demo User");
});

test("nothing moves when the script comes, and then the page works", async ({ app, context }) => {
  const page = await context.newPage();
  const { letGo } = await holdScripts(page);
  await openSilent(page, app, "/chats");
  const title = page.getByRole("heading", { name: "Your Chats" });
  await expect(title).toBeVisible();
  await staysPut(title, async () => {
    letGo();
    await isTaken(page);
  });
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
  letGo();
  await isTaken(page);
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
  letGo();
  await expect(dialog).toBeVisible();
  await page.keyboard.type("Weekend");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
});
