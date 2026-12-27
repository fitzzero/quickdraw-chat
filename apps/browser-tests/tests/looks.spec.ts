// The same pages in two looks: the bones, and dark glass. A look says how things look, and never
// what is there or where it is.

import type { Locator, Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
// ── quickdraw-game:start ──
import { holdCode, pictureOf } from "../pages-steps.js";
// ── quickdraw-game:end ──
import { menu } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has two");

/** One side of the switch. On a phone, that's in the menu. */
async function lookOf(page: Page, name: "Bones" | "Quickdraw"): Promise<Locator> {
  const choice = page.getByRole("button", { name });
  await expect(async () => {
    if (!(await choice.isVisible())) {
      await page.getByRole("button", { name: "Open menu" }).click({ timeout: 500 });
    }
    await expect(choice).toBeVisible({ timeout: 500 });
  }).toPass();
  return choice;
}
async function choose(page: Page, name: "Bones" | "Quickdraw"): Promise<void> {
  const choice = await lookOf(page, name);
  await choice.click();
  await expect(page.getByRole("button", { name, pressed: true })).toBeVisible();
}

/** Where everything is that somebody can see, press or hear of, by its words. */
async function places(page: Page): Promise<string[]> {
  const all: string[] = [];
  for (const role of [
    "button",
    "heading",
    "img",
    "link",
    "list",
    "listitem",
    "paragraph",
  ] as const) {
    for (const one of await page.getByRole(role).all()) {
      const { x, y, width, height } = (await one.boundingBox()) ?? {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
      };
      const at = [x, y, width, height].map((n) => Math.round(n)).join(" ");
      all.push(`${role} ${(await one.textContent()) ?? ""}: ${at}`);
    }
  }
  return all;
}

/** Takes the other look and goes back again, on the page with this title. */
async function nothingMoves(page: Page, title: string): Promise<void> {
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  // on a phone, this opens the menu for both
  await lookOf(page, "Bones");
  await expect(page.getByRole("link", { name: "Welcome 👋", exact: true })).toBeVisible();
  const before = await places(page);
  await choose(page, "Quickdraw");
  expect(await places(page)).toEqual(before);
  await choose(page, "Bones");
  expect(await places(page)).toEqual(before);
}

test("nothing moves when somebody takes another look", async ({ app, demo, open }) => {
  const page = await open("user", "/account");
  await nothingMoves(page, "This page isn't here yet.");
  await page.goto(addressOf(app, "/chats"));
  await nothingMoves(page, "Your Chats");
  await page.goto(addressOf(app, `/chats/${demo.chatId}`));
  await nothingMoves(page, "Welcome 👋");
  await page.goto(addressOf(app, "/nowhere"));
  await nothingMoves(page, "Not Found");
});

// ── quickdraw-game:start ──
test("nor does a list, with its first three places", async ({ open, rows }) => {
  await rows.scores({ user: 40, admin: 90, moderator: 7 });
  await nothingMoves(await open("user", "/scores"), "High Scores");
});
// ── quickdraw-game:end ──

// ── quickdraw-game:start ──
test.describe("somebody who changes the look while a page is on its way", () => {
  /** High Scores is there, and looks as after loading it again. */
  async function isRight(page: Page): Promise<void> {
    const title = page.getByRole("heading", { name: "High Scores" });
    await expect(title).toBeVisible();
    const picture = await pictureOf(title);
    await page.reload();
    await expect(title).toBeVisible();
    expect((await pictureOf(title)) === picture, "it looks as after loading it again").toBe(true);
  }

  test("has the new look on it", async ({ open }) => {
    const page = await open("user", "/nowhere");
    // Both looks are there already, and only the page isn't
    for (const name of ["Quickdraw", "Bones"] as const) await choose(page, name);
    const code = await holdCode(page);
    await menu(page, "High Scores");
    await code.isAsked();
    await choose(page, "Quickdraw");
    code.letGo();
    await isRight(page);
  });

  test("and back, has the old one", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const code = await holdCode(page);
    await choose(page, "Quickdraw");
    await code.isAsked();
    code.letPass();
    const comes = page.waitForResponse(/\/experimental\/chunks\//u);
    await menu(page, "High Scores");
    await comes;
    await choose(page, "Bones");
    code.letGo();
    await isRight(page);
  });
});
// ── quickdraw-game:end ──

test("the look stays on the device, for each page and after loading again", async ({
  app,
  open,
}) => {
  const page = await open("user", "/nowhere");
  await choose(page, "Quickdraw");
  await menu(page, "Chats");
  await expect(page).toHaveURL(addressOf(app, "/chats"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await lookOf(page, "Quickdraw");
  await expect(page.getByRole("button", { name: "Quickdraw", pressed: true })).toBeVisible();
});
