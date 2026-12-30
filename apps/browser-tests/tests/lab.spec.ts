// The library of the quickdraw-ui app: every part and every page of it, in all its states.

import type { Locator, Page } from "playwright/test";
import { EACH_LOOK, LOOKS } from "../../web-experimental/src/looks/names.js";
import { addressOf, expect, test } from "../fixtures.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app has the lab");

const titleOf = (page: Page, name: string): Locator =>
  page.getByRole("heading", { name, exact: true, level: 1 });
/** One state of what somebody has gone to, among all the others. A press opens it alone. */
const stateOf = (page: Page, says: string): Locator =>
  page.getByRole("figure", { name: says, exact: true }).getByRole("link", { name: says });
/** On a phone, some of it is behind a button. */
async function reach(page: Page, inside: Locator, button: string): Promise<void> {
  const opens = page.getByRole("button", { name: button });
  await expect(inside.or(opens)).toBeVisible();
  if (await opens.isVisible()) await opens.click();
  await expect(inside).toBeVisible();
}

test("the lab has all states of each part and page, and one of them alone works", async ({
  open,
}) => {
  const page = await open(null, "/lab");
  await expect(titleOf(page, "Sidebar")).toBeVisible();
  const states = page.getByRole("figure");
  const signIn = page.getByRole("link", { name: "Sign In", exact: true });
  await expect(stateOf(page, "signed out")).toBeVisible();
  const count = await states.count();
  await stateOf(page, "signed out").click();
  await expect(states).toHaveCount(0);
  await expect(signIn).toBeVisible();
  await page.getByRole("link", { name: `All ${String(count)} states` }).click();
  await expect(states).toHaveCount(count);

  const field = page.getByRole("textbox", { name: "Find a part or a page" });
  await reach(page, field, "All parts and pages");
  await field.fill("your chats");
  await field.press("Enter");
  await expect(titleOf(page, "Your chats")).toBeVisible();
  // It wears the first look by itself, and has all others. The light has a "Day", too
  const skins = page.getByRole("listitem").filter({ hasText: /^Skin/u });
  await reach(page, skins, "How one looks at it");
  for (const { name } of EACH_LOOK.slice(1).map((look) => LOOKS[look])) {
    await skins.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`skin=${name}`, "u"));
    await expect(states).not.toHaveCount(0);
  }
  // On a phone, the switches stay open for the next one
  await page.keyboard.press("Escape");
  await stateOf(page, "Name the chat").click();
  await expect(states).toHaveCount(0);
  const title = page.getByRole("textbox", { name: "Chat Title" });
  await title.fill("Weekend trip");
  await expect(title).toHaveValue("Weekend trip");

  const home = page.getByRole("link", { name: "Back to the app" });
  await reach(page, home, "All parts and pages");
  await home.click();
  await expect(page).toHaveURL(addressOf("/"));
});
