// The library of the experimental app: every part and every page of it, in all its looks.

import type { Locator, Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app has the lab");

const titleOf = (page: Page, name: string): Locator =>
  page.getByRole("heading", { name, exact: true, level: 1 });
/** One look of what somebody has gone to, among all the others. A press opens it alone. */
const lookOf = (page: Page, says: string): Locator =>
  page.getByRole("figure", { name: says, exact: true }).getByRole("link", { name: says });
/** On a phone, some of it is behind a button. */
async function reach(page: Page, inside: Locator, button: string): Promise<void> {
  const opens = page.getByRole("button", { name: button });
  await expect(inside.or(opens)).toBeVisible();
  if (await opens.isVisible()) await opens.click();
  await expect(inside).toBeVisible();
}

test("the lab has all looks of each part and page, and one of them alone works", async ({
  app,
  open,
}) => {
  const page = await open(null, "/lab");
  await expect(titleOf(page, "Sidebar")).toBeVisible();
  const looks = page.getByRole("figure");
  const signIn = page.getByRole("link", { name: "Sign In", exact: true });
  await expect(lookOf(page, "signed out")).toBeVisible();
  const count = await looks.count();
  await lookOf(page, "signed out").click();
  await expect(looks).toHaveCount(0);
  await expect(signIn).toBeVisible();
  await page.getByRole("link", { name: `All ${String(count)} looks` }).click();
  await expect(looks).toHaveCount(count);

  const field = page.getByRole("textbox", { name: "Find a part or a page" });
  await reach(page, field, "All parts and pages");
  await field.fill("your chats");
  await field.press("Enter");
  await expect(titleOf(page, "Your chats")).toBeVisible();
  const glass = page.getByRole("link", { name: "Quickdraw", exact: true });
  await reach(page, glass, "How one looks at it");
  await glass.click();
  await expect(page).toHaveURL(/skin=Quickdraw/u);
  // On a phone, the switches stay open for the next one
  await page.keyboard.press("Escape");
  await lookOf(page, "Name the chat").click();
  await expect(looks).toHaveCount(0);
  const title = page.getByRole("textbox", { name: "Chat Title" });
  await title.fill("Weekend trip");
  await expect(title).toHaveValue("Weekend trip");

  const home = page.getByRole("link", { name: "Back to the app" });
  await reach(page, home, "All parts and pages");
  await home.click();
  await expect(page).toHaveURL(addressOf(app, "/"));
});

test("an old address of the lab leads there", async ({ app, open }) => {
  const page = await open(null, "/lab/garden");
  await expect(titleOf(page, "Sidebar")).toBeVisible();
  await page.goto(addressOf(app, "/lab/index.html"));
  await expect(titleOf(page, "Sidebar")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(new URL(addressOf(app, "/lab")).pathname);
});
