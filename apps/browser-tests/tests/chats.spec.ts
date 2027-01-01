import { describePage, expect, test } from "../fixtures.js";
import { main, menu, staysPut } from "../steps.js";

describePage("/chats", "the list of chats", () => {
  test("nobody's chats yet: the page offers to make the first", async ({ open, rows }) => {
    const page = await open({ id: await rows.user("Newcomer") }, "/chats");
    await expect(page.getByText("You don't have any chats yet.")).toBeVisible();
    await page.getByRole("button", { name: "Create Your First Chat" }).click();
    await expect(page.getByRole("dialog", { name: "Create New Chat" })).toBeVisible();
  });

  test("the list is alive: an invitation adds a chat, a message moves its chat to the top", async ({
    open,
    rows,
    seeded,
    server,
  }) => {
    await rows.chat("Older plans", { admin: "Admin", user: "Read" });
    const page = await open("user", "/chats");
    const titles = main(page).getByRole("link");
    await expect(titles).toContainText(["Older plans", "Welcome 👋"]);
    const invited = await server.as(seeded.adminId).chatService.createChat({ title: "New plans" });
    await server.as(seeded.adminId).chatService.inviteUser({
      id: invited.id,
      userId: seeded.userId,
      level: "Read",
    });
    await expect(titles).toContainText(["New plans", "Older plans", "Welcome 👋"]);
    await server.as(seeded.adminId).messageService.postMessage({
      id: crypto.randomUUID(),
      chatId: seeded.chatId,
      text: "Anybody here?",
    });
    await expect(titles).toContainText(["Welcome 👋", "New plans", "Older plans"]);
  });

  test("a list that didn't load says so, and Try again loads it", async ({ open, server }) => {
    const mend = server.failLists("when asked");
    const page = await open("user", "/chats");
    const sorry = main(page).getByRole("heading", { name: "Couldn't load your chats" });
    await expect(sorry).toBeVisible();
    mend();
    await main(page).getByRole("button", { name: "Try again" }).click();
    await expect(main(page).getByRole("link", { name: "Welcome 👋" })).toBeVisible();
    await expect(sorry).toBeHidden();
  });

  test("a list that didn't load comes by itself once it can", async ({ open, server }) => {
    const mend = server.failLists();
    const page = await open("user", "/chats");
    const sorry = main(page).getByRole("heading", { name: "Couldn't load your chats" });
    await expect(sorry).toBeVisible();
    mend();
    // It's asked for again after 35 seconds at most
    await expect(main(page).getByRole("link", { name: "Welcome 👋" })).toBeVisible({
      timeout: 45_000,
    });
    await expect(sorry).toBeHidden();
  });

  test("a new chat that can't be made says why, and can be tried again", async ({
    open,
    server,
  }) => {
    const page = await open("user", "/chats");
    await page.getByRole("button", { name: "New Chat" }).click();
    const form = page.getByRole("dialog", { name: "Create New Chat" });
    await form.getByRole("textbox", { name: "Chat Title" }).fill("Weekend");
    server.refuseNext("createChat");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(form.getByText("Something went wrong. Try again.")).toBeVisible();
    await expect(form.getByRole("textbox", { name: "Chat Title" })).toHaveValue("Weekend");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(form).toBeHidden();
    await menu(page, "Chats");
    await expect(main(page).getByRole("link", { name: "Weekend" })).toHaveCount(1);
  });
});

describePage(["/chats", "/chats/[chatId]"], "a new chat", () => {
  test("Enter makes one, and leads into it", async ({ open }) => {
    const page = await open("user", "/chats");
    await page.getByRole("button", { name: "New Chat" }).click();
    await page.getByRole("textbox", { name: "Chat Title" }).fill("Weekend");
    await page.keyboard.press("Enter");
    await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
    await menu(page, "Chats");
    await expect(main(page).getByRole("link", { name: "Weekend" })).toHaveCount(1);
  });
});

describePage(["/chats", "/chats/[chatId]"], "a long list of chats", () => {
  test("a menu leaves me where I am in it, and Back returns there", async ({
    isMobile,
    open,
    rows,
  }) => {
    for (let number = 1; number <= 40; number += 1) {
      await rows.chat(`Talk ${String(number).padStart(2, "0")}`, { user: "Read" });
    }
    const page = await open("user", "/chats");
    // the newest come first
    const talk = main(page).getByRole("link", { name: "Talk 05" });
    await talk.scrollIntoViewIfNeeded();
    await expect(main(page).getByRole("heading", { name: "Your Chats" })).not.toBeInViewport();
    const [button, inside] = isMobile
      ? ["Open menu", page.getByRole("link", { name: "Home", exact: true })]
      : ["Demo User", page.getByText("Sign Out", { exact: true })];
    await staysPut(talk, async () => {
      await page.getByRole("button", { name: button }).click();
      await expect(inside).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(inside).toBeHidden();
    });
    await staysPut(talk, async () => {
      await talk.click();
      await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
      // a chat can come toward the mouse, so that's elsewhere by then
      await page.mouse.move(0, 0);
      await page.goBack();
      await expect(talk).toBeVisible();
    });
  });
});
