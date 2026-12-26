import { addressOf, describePage, expect, test } from "../fixtures.js";
import { main, menu, tabTo, userMenu } from "../steps.js";

describePage(
  ["/", "/chats", "/chats/[chatId]", "/profile", "/account", "/admin"],
  "finding one's way",
  () => {
    test("the menu leads to every page, and Back returns", async ({ open }) => {
      const page = await open("admin", "/");
      await menu(page, "Chats");
      await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
      // the latest chats stand in the menu too
      await menu(page, "Welcome 👋");
      await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
      await userMenu(page, "Demo Admin", "Profile");
      await expect(main(page).getByRole("heading", { name: "Demo Admin" })).toBeVisible();
      await userMenu(page, "Demo Admin", "Account");
      await expect(page.getByRole("heading", { name: "Account Settings" })).toBeVisible();
      await userMenu(page, "Demo Admin", "Admin");
      await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("heading", { name: "Account Settings" })).toBeVisible();
      await page.goBack();
      await expect(main(page).getByRole("heading", { name: "Demo Admin" })).toBeVisible();
    });
  },
);

describePage(["/chats", "/chats/[chatId]"], "without a mouse", () => {
  test("into a chat, a message, and back, with the keyboard alone", async ({ isMobile, open }) => {
    test.skip(isMobile, "a phone has no keyboard");
    const page = await open("user", "/chats");
    await tabTo(page, main(page).getByRole("link", { name: "Welcome 👋" }));
    await page.keyboard.press("Enter");
    await tabTo(page, page.getByRole("textbox", { name: "Message" }));
    await page.keyboard.type("No mouse needed");
    await page.keyboard.press("Enter");
    await expect(page.getByText("No mouse needed")).toBeVisible();
    await tabTo(page, page.getByRole("link", { name: "Chats", exact: true }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  });
});

describePage(["/nowhere", "/"], "an address that no page has", () => {
  test("says so, and leads home", async ({ app, open }) => {
    const page = await open(null, "/nowhere/at-all");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    await page.getByRole("link", { name: "Go Home" }).click();
    await expect(page).toHaveURL(addressOf(app, "/"));
  });
});

describePage(["/", "/chats"], "the first picture", () => {
  test("before any script: the menu on a desk, its button on a phone", async ({
    app,
    browser,
    isMobile,
    viewport,
  }) => {
    const window = await browser.newContext({ viewport, isMobile, javaScriptEnabled: false });
    const page = await window.newPage();
    for (const path of ["/", "/chats"]) {
      await page.goto(addressOf(app, path));
      await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible({
        visible: isMobile,
      });
      await expect(page.getByRole("link", { name: "Home", exact: true })).toBeVisible({
        visible: !isMobile,
      });
    }
    await window.close();
  });
});
