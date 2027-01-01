// The home of whoever looks after the app, as the quickdraw-ui app has it: its cards, the menu beside
// them, and what happens when somebody's rights change. The page of one service is the standard app's.

import type { Locator, Page } from "playwright/test";
import { standInARow } from "../board-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { holdAnswers } from "../pages-steps.js";
import { main, menu, topOf, userMenu } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does it like that");

const dashboard = (page: Page): Locator => page.getByRole("heading", { name: "Admin Dashboard" });
const denied = (page: Page): Locator => page.getByRole("heading", { name: "Access Denied" });
const cards = (page: Page): Locator => main(page).getByRole("link", { name: "Manage entries" });
/** Only the standard app has the page of a service, so its bar offers this one. */
const inStandard = (page: Page): Locator => page.getByRole("button", { name: "quickdraw-ui app" });

test("three cards stand beside each other on a desk, two in a narrow window, and one on a phone", async ({
  isMobile,
  open,
}) => {
  const page = await open("admin", "/admin");
  const card = (name: string): Locator => cards(page).filter({ hasText: name });
  const [first, second, third] = [card("Chats"), card("Documents"), card("Messages")];
  const fourth = card("Push Subscriptions");
  await expect(fourth).toBeVisible();
  if (isMobile) {
    expect(await topOf(second)).toBeGreaterThan(await topOf(first));
    return;
  }
  await standInARow(page, first, second, third);
  expect(await topOf(fourth)).toBeGreaterThan(await topOf(first));
  await page.setViewportSize({ width: 1000, height: 800 });
  // The cards go to their new rows first
  await expect(async () => {
    expect(await topOf(third)).toBeGreaterThan(await topOf(second));
  }).toPass();
  await standInARow(page, first, second);
});

test("nothing moves when the cards come: their gray places are as high", async ({
  isMobile,
  open,
}) => {
  const page = await open("admin", "/nowhere");
  const { letGo } = await holdAnswers(page, "adminMeta");
  await page.goto(addressOf("/admin"));
  // A screen reader says nothing about them
  const unheard = { includeHidden: true };
  const gray = main(page)
    .getByRole("list", { name: "Gray card", ...unheard })
    .getByRole("listitem", unheard);
  const count = isMobile ? 3 : 6;
  await expect(gray).toHaveCount(count);
  /** As many as there are gray ones, in two rows on a desk. A list's own element around each has no size. */
  const placesOf = (all: Locator) =>
    all.evaluateAll(
      (ones, most) =>
        ones.slice(0, most).map((one) => {
          const seen = one.role === "listitem" ? one.firstElementChild : one;
          const { x, y, width, height } = seen?.getBoundingClientRect() ?? new DOMRect();
          return [x, y, width, height].map((n) => Math.round(n));
        }),
      count,
    );
  const places = await placesOf(gray);
  letGo();
  await expect(gray).toHaveCount(0);
  // An app without the game has fewer services than there were gray places
  const now = await placesOf(cards(page));
  expect(now.length).toBeGreaterThan(2);
  expect(now).toEqual(places.slice(0, now.length));
});

test("the menu has the services in the place of the pages, and the pages again elsewhere", async ({
  isMobile,
  open,
}) => {
  const page = await open("admin", "/account");
  const loads: string[] = [];
  page.on("domcontentloaded", () => loads.push(page.url()));
  await userMenu(page, "Demo Admin", "Admin");
  await expect(dashboard(page)).toBeVisible();
  await expect(page).toHaveTitle("Admin Dashboard");
  await expect(cards(page)).not.toHaveCount(0);
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  const link = (name: string): Locator => page.getByRole("link", { name, exact: true });
  await expect(link("Push Subscriptions")).toBeVisible();
  await expect(link("Boards")).toBeHidden();
  // Who is here stands below it, as on every page
  await expect(page.getByRole("button", { name: "Demo Admin" })).toBeVisible();
  await link("Back to App").click();
  await expect(page).toHaveURL(addressOf("/"));
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await expect(link("Boards")).toBeVisible();
  await expect(link("Back to App")).toBeHidden();
  expect(loads).toEqual([]);
});

test("whoever isn't signed in is asked to do that, and has the menu of the app", async ({
  open,
}) => {
  const page = await open(null, "/admin");
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await menu(page, "Boards");
  await expect(page).toHaveURL(addressOf("/board"));
});

test("with one service one goes straight to it, and Back leads to where one was before", async ({
  open,
  rows,
}) => {
  const id = await rows.user("Chat Keeper", { chatService: "Admin" });
  const page = await open({ id }, "/account");
  await userMenu(page, "Chat Keeper", "Admin");
  await expect(page).toHaveURL(addressOf("/admin/chatService"));
  await expect(inStandard(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(addressOf("/account"));
  await expect(page.getByRole("heading", { name: "Account Settings" })).toBeVisible();
});

test("the first right lets somebody in at once", async ({ open, seeded, server }) => {
  const page = await open("user", "/admin");
  await expect(denied(page)).toBeVisible();
  const { userService } = server.as(seeded.adminId);
  await userService.adminUpdate({
    id: seeded.userId,
    data: { serviceAccess: { chatService: "Admin" } },
  });
  await expect(page).toHaveURL(addressOf("/admin/chatService"));
  await expect(inStandard(page)).toBeVisible();
});

test("cards come and go with somebody's rights, until none is left", async ({
  open,
  seeded,
  server,
}) => {
  const page = await open("user", "/admin");
  await expect(denied(page)).toBeVisible();
  const give = async (...services: readonly string[]): Promise<void> => {
    const serviceAccess = Object.fromEntries(services.map((name) => [name, "Admin" as const]));
    const { userService } = server.as(seeded.adminId);
    await userService.adminUpdate({ id: seeded.userId, data: { serviceAccess } });
  };
  await give("chatService", "documentService", "userService");
  await expect(dashboard(page)).toBeVisible();
  await expect(cards(page)).toHaveText([/Chats/u, /Documents/u, /Users/u]);
  await give("chatService", "userService");
  await expect(cards(page)).toHaveText([/Chats/u, /Users/u]);
  await give();
  await expect(denied(page)).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Go Home" }).click();
  await expect(page).toHaveURL(addressOf("/"));
});

test("says when nobody knows the services, and asks again", async ({ open, rows, server }) => {
  const id = await rows.user("Chat Keeper", { chatService: "Admin" });
  const page = await open({ id }, "/nowhere");
  // The page asks once more by itself before it says so
  server.refuseNext("adminMeta");
  server.refuseNext("adminMeta");
  await page.goto(addressOf("/admin"));
  await expect(page.getByRole("heading", { name: "Couldn't load the services" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(addressOf("/admin/chatService"));
});

test("changes over to the standard app at the same address", async ({ open }) => {
  const page = await open("admin", "/admin");
  await page.getByRole("button", { name: "Standard app" }).click();
  await expect(inStandard(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/admin"));
  await expect(dashboard(page)).toBeVisible();
});
