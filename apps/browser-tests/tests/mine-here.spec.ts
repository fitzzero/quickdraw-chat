// What only the quickdraw-ui app's pages about oneself do: day and night, and what one can press there.

import type { Page } from "playwright/test";
import { expect, test } from "../fixtures.js";
import { barsOf, signOutElsewhere } from "../pages-steps.js";
import { main, menu } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does this");

/** By day or at night, as the page itself has it. */
const isDark = (page: Page): Promise<boolean> =>
  // oxlint-disable-next-line project/by-role-and-name -- how the whole page looks
  page.evaluate(() => {
    const [r = 0, g = 0, b = 0] =
      getComputedStyle(document.body)
        .backgroundColor.match(/[\d.]+/gu)
        ?.map(Number) ?? [];
    return r + g + b < 384;
  });

test.describe("day and night", () => {
  test.skip(({ look }) => look === "quickdraw", "there, the switch leads to another look (looks)");

  test("one switches it, for all pages of this browser", async ({ open }) => {
    const page = await open("user", "/account");
    const dark = page.getByRole("switch", { name: "Dark Mode" });
    await expect(dark).not.toBeChecked();
    expect(await isDark(page)).toBe(false);
    const byDay = await barsOf(page);
    await expect(main(page).getByText(/^As on your device/u)).toBeVisible();
    await dark.click();
    await expect(dark).toBeChecked();
    await expect(main(page).getByText(/^Kept here/u)).toBeVisible();
    await expect.poll(() => isDark(page)).toBe(true);
    // Whatever the device says, the bar of a phone's browser has the color of the night
    const atNight = byDay[1];
    expect(await barsOf(page)).toEqual([atNight, atNight]);
    await page.reload();
    await expect(dark).toBeChecked();
    expect(await isDark(page)).toBe(true);
    await menu(page, "Chats");
    await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
    expect(await isDark(page)).toBe(true);
    // The list of boards is a document of its own
    await menu(page, "Boards");
    await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
    expect(await isDark(page)).toBe(true);
    await page.goBack();
    await page.goBack();
    await dark.click();
    await expect.poll(() => isDark(page)).toBe(false);
    expect(await barsOf(page)).toEqual(byDay);
  });

  test("it's as on the device until then, and again when somebody goes back to that", async ({
    open,
  }) => {
    const page = await open("user", "/account");
    const dark = page.getByRole("switch", { name: "Dark Mode" });
    await expect(dark).not.toBeChecked();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(dark).toBeChecked();
    expect(await isDark(page)).toBe(true);
    // By day, although the device says night
    await dark.click();
    await expect.poll(() => isDark(page)).toBe(false);
    await page.emulateMedia({ colorScheme: "light" });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(dark).not.toBeChecked();
    expect(await isDark(page)).toBe(false);
    // Somebody goes with the device again
    await dark.click();
    await expect(dark).toBeChecked();
    await page.emulateMedia({ colorScheme: "light" });
    await expect(dark).not.toBeChecked();
    expect(await isDark(page)).toBe(false);
  });
});

test("whoever can't sign out everywhere stays, and reads why", async ({ open }) => {
  const page = await open("user", "/account");
  const question = page.getByRole("dialog", { name: "Sign out all devices?" });
  const asks = page.getByRole("button", { name: "Sign Out All Devices" });
  await asks.click();
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  await page.route(/\/auth\/logout-all/u, (route) => route.fulfill({ status: 500 }));
  await asks.click();
  await question.getByRole("button", { name: "Sign Out All Devices" }).click();
  await expect(page.getByText(/^Not signed out: /u)).toBeVisible();
  await expect(question).toBeHidden();
  await expect(main(page).getByText("user@demo.local")).toBeVisible();
});

test("what nobody can use says so", async ({ open }) => {
  const page = await open("user", "/account");
  await expect(main(page).getByText("Notifications aren't set up on this server")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Notifications" })).toBeDisabled();
  for (const name of ["Manage", "Delete"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
  }
});

test("the pencil marks the whole name, and Cancel takes nothing over", async ({ open }) => {
  const page = await open("user", "/profile");
  await page.getByRole("button", { name: "Edit display name" }).click();
  // One can type at once
  await page.keyboard.type("Robin");
  await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue("Robin");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page).getByRole("heading", { name: "Demo User" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit display name" })).toBeFocused();
});

test("whoever signs in again in another window finds the name that they had begun here", async ({
  open,
}) => {
  const page = await open("user", "/profile");
  await page.getByRole("button", { name: "Edit display name" }).click();
  const name = page.getByRole("textbox", { name: "Display name" });
  await name.fill("Robin");
  const { signIn, comeBack } = await signOutElsewhere(page);
  await signIn("Demo User");
  await comeBack();
  await expect(name).toHaveValue("Robin");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(main(page).getByRole("heading", { name: "Robin" })).toBeVisible();
});
