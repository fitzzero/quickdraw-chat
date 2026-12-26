import { PAGES, type AppPage } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { main } from "../steps.js";

// Whoever builds a page and forgets the list in apps.ts hears of it here
test("a page that isn't in the list isn't there", async ({ app, open }) => {
  const built: readonly AppPage[] = app.pages === "all" ? PAGES : app.pages;
  const there = [...built, ...(app.begun ?? [])];
  const page = await open("user", "/nowhere");
  for (const missing of PAGES.filter((each) => !there.includes(each))) {
    await page.goto(addressOf(app, missing.replaceAll(/\[\w+\]/g, "any")));
    await expect(main(page).getByText("This page isn't here yet."), missing).toBeVisible();
  }
});
