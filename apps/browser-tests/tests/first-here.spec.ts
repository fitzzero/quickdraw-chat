// What one sees of the experimental app's pages before their script has come. The build writes that
// into their HTML, and the script takes it over.

import type { Page } from "playwright/test";
import { type App, STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { places } from "../pages-steps.js";
import { main, staysPut } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

/** Each of its own pages, and the title that one finds there. */
const PAGES = [
  ["/", "quickdraw"],
  ["/chats", "Your Chats"],
  ["/auth/login", "Welcome"],
  // ── quickdraw-game:start ──
  ["/scores", "High Scores"],
  // ── quickdraw-game:end ──
] as const;

/** Opens a page whose server says nothing, so it only knows what it brings along. */
async function openSilent(page: Page, app: App, path: string): Promise<void> {
  await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
  await page.route(/\/auth\/providers/u, () => undefined);
  await page.goto(addressOf(app, path), { waitUntil: "commit" });
}
/** The script of this page only comes when somebody says so. */
async function holdScripts(page: Page): Promise<{ readonly letGo: () => void }> {
  const line = { letGo: (): void => undefined };
  const held = new Promise<void>((go) => {
    line.letGo = go;
  });
  await page.route(/\/experimental\/.+\.js/u, async (route) => {
    await held;
    await route.continue();
  });
  return {
    letGo: () => {
      line.letGo();
    },
  };
}
/** Waits until the script has it: what the build has written has a mark until then. */
const isTaken = (page: Page): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  expect(page.locator("#page > [data-in]")).toHaveCount(0);

for (const [path, title] of PAGES) {
  test(`${path} is there without its script, and is the same with it`, async ({ app, context }) => {
    const before = await context.newPage();
    await holdScripts(before);
    await openSilent(before, app, path);
    await expect(before.getByRole("heading", { name: title, exact: true })).toBeVisible();
    // With a question behind its address, the script writes the page itself
    const after = await context.newPage();
    await openSilent(after, app, `${path}?anew`);
    await isTaken(after);
    await expect(after.getByRole("heading", { name: title, exact: true })).toBeVisible();
    expect(await places(before)).toEqual(await places(after));
    await expect(after).toHaveTitle(await before.title());
  });
}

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
  const chat = "/chats/cm0000000000000000000000";
  await openSilent(page, app, chat);
  await expect(page).toHaveTitle("Chat");
  const standard = page.getByRole("link", { name: "Open in the standard app" });
  await expect(standard).toHaveAttribute("href", chat);
  await openSilent(page, app, "/");
  await standard.click();
  await expect(page).toHaveURL(addressOf(STANDARD, "/"));
});
