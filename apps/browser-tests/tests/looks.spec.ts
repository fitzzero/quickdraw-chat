// The same pages in two looks: the bones, and dark glass. A look says how things look, and never
// what is there or where it is.

import type { Locator, Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import {
  // ── quickdraw-game:start ──
  holdCode,
  // ── quickdraw-game:end ──
  pictureOf,
  places,
} from "../pages-steps.js";
import { main, menu } from "../steps.js";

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

/** Takes the other look and goes back again, on the page with this title. */
async function nothingMoves(
  page: Page,
  name: string,
  inOther = (line: string): string => line,
): Promise<void> {
  // On a desk, the name of a chat is there once more, beside it
  await expect(page.getByRole("heading", { name, exact: true })).not.toHaveCount(0);
  // on a phone, this opens the menu for both
  await lookOf(page, "Bones");
  await expect(page.getByRole("link", { name: "Welcome 👋", exact: true })).toBeVisible();
  const before = await places(page);
  await choose(page, "Quickdraw");
  expect(await places(page)).toEqual(before.map(inOther));
  await choose(page, "Bones");
  expect(await places(page)).toEqual(before);
}

test("nothing moves when somebody takes another look", async ({ app, demo, open }) => {
  const page = await open("user", "/admin");
  await nothingMoves(page, "This page isn't here yet.");
  await page.goto(addressOf(app, "/profile"));
  await nothingMoves(page, "Profile");
  await page.goto(addressOf(app, "/account"));
  // All that a page says about its look
  await nothingMoves(page, "Account Settings", (line) =>
    line.replace("As on your device, until you switch it", "“Quickdraw” is always dark"),
  );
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
    // This page's own code comes first, or it would be held as well
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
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

test.describe("a chat in the list", () => {
  /** How large one sees it, once it stands still. Whatever comes toward the hand looks larger. */
  async function sizeOf(what: Locator): Promise<number> {
    await pictureOf(what);
    return (await what.boundingBox())?.width ?? 0;
  }
  const chat = (page: Page): Locator => main(page).getByRole("link", { name: /^Welcome/u });

  test("comes toward the mouse in the glass, goes in when pressed, and stays flat in the bones", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    const welcome = chat(page);
    const flat = await sizeOf(welcome);
    await welcome.hover();
    expect(await sizeOf(welcome)).toBe(flat);
    await choose(page, "Quickdraw");
    expect(await sizeOf(welcome)).toBe(flat);
    await welcome.hover();
    expect(await sizeOf(welcome)).toBeGreaterThan(flat);
    await page.mouse.down();
    expect(await sizeOf(welcome)).toBeLessThan(flat);
    // Whoever lets go elsewhere has pressed nothing
    await page.mouse.move(2, 2);
    await page.mouse.up();
    expect(await sizeOf(welcome)).toBe(flat);
    await expect(page).toHaveTitle("Your Chats");
  });

  test("is the only thing that does: what stands in the bar and in the menu stays flat", async ({
    isMobile,
    open,
  }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    await choose(page, "Quickdraw");
    const others = [
      page.getByRole("button", { name: "Chats", exact: true }),
      page.getByRole("button", { name: "Hide the latest chats" }),
      page.getByRole("link", { name: "Welcome 👋", exact: true }),
      page.getByRole("button", { name: "Demo User" }),
    ];
    for (const other of others) {
      const flat = await sizeOf(other);
      await other.hover();
      expect(await sizeOf(other)).toBe(flat);
    }
  });

  test("only goes in for whoever wants less motion", async ({ isMobile, open }) => {
    test.skip(isMobile, "a phone has no mouse");
    const page = await open("user", "/chats");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choose(page, "Quickdraw");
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
    await choose(page, "Quickdraw");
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
