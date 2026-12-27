// The pages that the experimental app draws in one frame. One goes from one to the next without
// loading anything, and that has to be right where a browser would do it by itself.

import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { menu } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has these");

/** Counts how often a page has been loaded, from now on. */
function countLoads(page: Page): { readonly times: number } {
  const loads = { times: 0 };
  page.on("domcontentloaded", () => {
    loads.times += 1;
  });
  return loads;
}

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
});

test.describe("from page to page", () => {
  test("without loading, there and back, with the title in the tab", async ({ app, open }) => {
    const page = await open("user", "/scores");
    await expect(page.getByRole("heading", { name: "High Scores" })).toBeVisible();
    const loads = countLoads(page);
    await menu(page, "Chats");
    await expect(page.getByText("This page isn't here yet.")).toBeVisible();
    await expect(page).toHaveURL(addressOf(app, "/chats"));
    await menu(page, "High Scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    await expect(page).toHaveTitle("High Scores");
    await page.goBack();
    await expect(page).toHaveURL(addressOf(app, "/chats"));
    await expect(page.getByText("This page isn't here yet.")).toBeVisible();
    await page.goForward();
    await expect(page).toHaveTitle("High Scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    expect(loads.times).toBe(0);
    // the home page is another document
    await menu(page, "Home");
    await expect(page.getByRole("link", { name: "Standard app" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveTitle("High Scores");
  });

  test("Ctrl and the middle button open another tab, as everywhere", async ({ isMobile, open }) => {
    test.skip(isMobile, "a phone has neither");
    const page = await open("user", "/scores");
    const link = page.getByRole("link", { name: "Chats", exact: true });
    for (const how of [{ modifiers: ["ControlOrMeta" as const] }, { button: "middle" as const }]) {
      const opened = page.context().waitForEvent("page");
      await link.click(how);
      const tab = await opened;
      await expect(tab.getByText("This page isn't here yet.")).toBeVisible();
      await tab.close();
    }
    await expect(page).toHaveTitle("High Scores");
  });

  test("the last press counts, however long a page takes to come", async ({ app, open }) => {
    const page = await open("user", "/nowhere");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const held: (() => void)[] = [];
    await page.route(/\/experimental\/chunks\//u, async (route) => {
      await new Promise<void>((go) => {
        held.push(go);
      });
      await route.continue();
    });
    await menu(page, "High Scores");
    await menu(page, "Game");
    await expect(page.getByText("This page isn't here yet.")).toBeVisible();
    for (const go of held) go();
    await expect(page).toHaveURL(addressOf(app, "/game"));
    await expect(page.getByText("This page isn't here yet.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "High Scores" })).toBeHidden();
  });
});

test.describe("a deploy in between", () => {
  test("the next page has other files by then, so it's loaded for real", async ({ app, open }) => {
    const page = await open("user", "/nowhere");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const loads = countLoads(page);
    const old = { isGone: true };
    await page.route(/\/experimental\/chunks\//u, (route) =>
      old.isGone ? route.fulfill({ status: 404, body: "Not Found" }) : route.continue(),
    );
    page.once("framenavigated", () => {
      old.isGone = false;
    });
    await menu(page, "High Scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    await expect(page).toHaveURL(addressOf(app, "/scores"));
    expect(loads.times).toBe(1);
  });

  test("while the web server is away, the page stays and says so", async ({ app, open }) => {
    const page = await open("user", "/nowhere");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const server = { isAway: true };
    await page.route(/\/experimental/u, (route) =>
      server.isAway ? route.abort("connectionrefused") : route.continue(),
    );
    await menu(page, "High Scores");
    await expect(page.getByText("Reconnecting…")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    server.isAway = false;
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
    await expect(page).toHaveURL(addressOf(app, "/scores"));
  });
});

test.describe("the frame", () => {
  test("knows who is here, and leads back after signing in", async ({ app, open }) => {
    const page = await open(null, "/scores");
    await menu(page, "Sign In");
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo Moderator" }).click();
    await expect(page).toHaveURL(addressOf(app, "/scores"));
    await menu(page, "Welcome 👋");
    await expect(page.getByText("This page isn't here yet.")).toBeVisible();
  });
});
