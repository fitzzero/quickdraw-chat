// No page gets the contracts' schemas, or zod at all: `@project/shared` has a build for browsers without
// them (packages/shared/tsup.config.ts).
// ── quickdraw-game:start ──
// There are two exceptions: a page that hosts a party, and Discord's own code in its Activity, which isn't
// opened here.
// ── quickdraw-game:end ──

import type { Locator, Page } from "playwright/test";
import type { App, AppPage } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { main } from "../steps.js";

test.skip(({ isMobile }) => isMobile, "a page gets the same scripts on every screen");

/** From now on, this page gets no script that isn't read before. Answers with those that have zod in them. */
async function readScripts(page: Page): Promise<{
  readonly all: ReadonlySet<string>;
  readonly withSchemas: ReadonlySet<string>;
}> {
  const [all, withSchemas] = [new Set<string>(), new Set<string>()];
  await page.route(/\.js(?:\?|$)/u, async (route) => {
    const response = await route.fetch();
    const { pathname } = new URL(route.request().url());
    all.add(pathname);
    if (/\$Zod|ZodError/u.test(await response.text())) withSchemas.add(pathname);
    await route.fulfill({ response });
  });
  return { all, withSchemas };
}

/** A page, and what one sees there once its scripts run. */
type Stop = readonly [page: AppPage, path: string, seen: (page: Page) => Locator];
const titled =
  (name: string) =>
  (page: Page): Locator =>
    main(page).getByRole("heading", { name, exact: true });
const hasPage = (app: App, page: AppPage): boolean =>
  app.pages === "all" || app.pages.includes(page) || app.begun?.includes(page) === true;

async function visit(page: Page, app: App, stops: readonly Stop[]): Promise<void> {
  const { all, withSchemas } = await readScripts(page);
  for (const [name, path, seen] of stops) {
    if (!hasPage(app, name)) continue;
    await page.goto(addressOf(path));
    await expect(seen(page)).toBeVisible();
  }
  // Some come after what one sees, and they're read as well
  await page.unrouteAll({ behavior: "wait" });
  expect(all.size, "scripts that were read").toBeGreaterThan(5);
  expect([...withSchemas], "scripts with zod in them").toEqual([]);
}

test("somebody who isn't signed in gets no schema", async ({ app, open }) => {
  const page = await open(null, "/nowhere");
  await visit(page, app, [
    ["/", "/", (at) => at.getByRole("link", { name: "Sign In" })],
    [
      "/auth/login",
      "/auth/login",
      (at) => at.getByRole("button", { name: "Continue as demo user" }),
    ],
    // ── quickdraw-game:start ──
    ["/scores", "/scores", titled("High Scores")],
    // ── quickdraw-game:end ──
  ]);
});

test("nor does somebody who is, on any page", async ({
  app,
  seeded,
  open,
  // ── quickdraw-experimental:start ──
  rows,
  // ── quickdraw-experimental:end ──
}) => {
  const page = await open("admin", "/nowhere");
  await visit(page, app, [
    ["/", "/", (at) => at.getByRole("button", { name: "Demo Admin" })],
    ["/chats", "/chats", titled("Your Chats")],
    [
      "/chats/[chatId]",
      `/chats/${seeded.chatId}`,
      (at) => main(at).getByText("Welcome to the demo chat!"),
    ],
    ["/profile", "/profile", titled("Profile")],
    ["/account", "/account", titled("Account Settings")],
    ["/admin", "/admin", titled("Admin Dashboard")],
    [
      "/admin/[serviceName]",
      "/admin/userService",
      (at) => at.getByRole("row", { name: "user@demo.local" }),
    ],
  ]);
  if (hasPage(app, "/admin/[serviceName]")) {
    // The editor of somebody's rights looks which of the levels that are stored it knows
    await page.getByRole("row", { name: "user@demo.local" }).click();
    await expect(page.getByRole("button", { name: "Grant All" })).toBeVisible();
  }
  // ── quickdraw-experimental:start ──
  if (app.name === "quickdraw-ui") {
    const board = await rows.board("Sketch", { user: "Read" });
    await visit(page, app, [
      ["/", "/inputs", (at) => at.getByRole("combobox", { name: "Shirt size" })],
      ["/", "/board", (at) => at.getByRole("button", { name: "New" })],
      ["/", `/board/${board}`, (at) => at.getByText("Sketch")],
    ]);
  }
  // ── quickdraw-experimental:end ──
});

// ── quickdraw-game:start ──
test("the game's schemas come once somebody hosts a party, because then their page is the server", async ({
  app,
  open,
}) => {
  test.skip(!hasPage(app, "/game"), "only the standard app has the game");
  const page = await open("user", "/nowhere");
  const { all, withSchemas } = await readScripts(page);
  await page.goto(addressOf("/game"));
  const host = page.getByRole("button", { name: "Host a party" });
  await expect(host).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
  expect(all.size, "scripts that were read").toBeGreaterThan(5);
  expect([...withSchemas]).toEqual([]);
  await host.click();
  await expect(page.getByText("You host this party")).toBeVisible();
  expect(withSchemas.size).toBeGreaterThan(0);
});
// ── quickdraw-game:end ──
