import { addressOf, describePage, expect, test } from "../fixtures.js";
import { main, menu, tabTo, topOf, userMenu } from "../steps.js";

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

describePage(["/account", "/chats"], "from one long page to the next", () => {
  test("it starts with its title below the bar, however far down I was", async ({
    open,
    rows,
    viewport,
  }) => {
    for (let number = 1; number <= 20; number += 1) {
      await rows.chat(`Talk ${String(number)}`, { user: "Read" });
    }
    const page = await open("user", "/account");
    // so low that both pages are longer
    const width = viewport?.width ?? 1280;
    await page.setViewportSize({ width, height: 400 });
    const wheel = async (by: number): Promise<void> => {
      // over the page: a click in the menu left the mouse there
      await page.mouse.move(width * 0.6, 200);
      await page.mouse.wheel(0, by);
    };
    const bar = await page.getByRole("banner").boundingBox();
    const belowTheBar = (bar?.y ?? 0) + (bar?.height ?? 0);
    const account = main(page).getByRole("heading", { name: "Account Settings" });
    const chats = main(page).getByRole("heading", { name: "Your Chats" });

    // from the very end
    const end = page.getByRole("button", { name: "Sign Out All Devices" });
    await expect(end).toBeAttached();
    await end.scrollIntoViewIfNeeded();
    await expect(end).toBeInViewport();
    await menu(page, "Chats");
    await expect(chats).toBeVisible();
    expect(await topOf(chats)).toBeGreaterThanOrEqual(belowTheBar);

    // from a little way down, where the next title would lie half under the bar
    const before = await topOf(chats);
    await wheel(50);
    await expect.poll(() => topOf(chats)).toBe(before - 50);
    await userMenu(page, "Demo User", "Account");
    await expect(account).toBeVisible();
    expect(await topOf(account)).toBeGreaterThanOrEqual(belowTheBar);
  });
});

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

describePage("/nowhere", "an address that no page has", () => {
  test("says so, and leads home", async ({ open }) => {
    const page = await open(null, "/nowhere/at-all");
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    await page.getByRole("link", { name: "Go Home" }).click();
    await expect(page).toHaveURL(addressOf("/"));
  });

  test("answers so, too, for whoever only reads the status", async ({ open }) => {
    const page = await open(null, "/");
    const answer = await page.goto(addressOf("/nowhere/at-all"));
    expect(answer?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  });
});

describePage(["/", "/chats"], "the first picture", () => {
  test("before any script: the menu on a desk, its button on a phone", async ({
    browser,
    isMobile,
    viewport,
  }) => {
    const window = await browser.newContext({ viewport, isMobile, javaScriptEnabled: false });
    const page = await window.newPage();
    for (const path of ["/", "/chats"]) {
      await page.goto(addressOf(path));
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
