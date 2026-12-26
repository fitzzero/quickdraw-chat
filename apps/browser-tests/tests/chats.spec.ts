import { describePage, expect, test } from "../fixtures.js";
import { main, menu } from "../steps.js";

describePage("/chats", "the list of chats", () => {
  test("nobody's chats yet: the page offers to make the first", async ({ open, rows }) => {
    const page = await open({ id: await rows.user("Newcomer") }, "/chats");
    await expect(page.getByText("You don't have any chats yet.")).toBeVisible();
    await page.getByRole("button", { name: "Create Your First Chat" }).click();
    await expect(page.getByRole("dialog", { name: "Create New Chat" })).toBeVisible();
  });

  test("the list is alive: an invitation adds a chat, a message moves its chat to the top", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    await rows.chat("Older plans", { admin: "Admin", user: "Read" });
    const page = await open("user", "/chats");
    const titles = main(page).getByRole("link");
    await expect(titles).toContainText(["Older plans", "Welcome 👋"]);
    const invited = await api.as(demo.adminId).chatService.createChat({ title: "New plans" });
    await api.as(demo.adminId).chatService.inviteUser({
      id: invited.id,
      userId: demo.userId,
      level: "Read",
    });
    await expect(titles).toContainText(["New plans", "Older plans", "Welcome 👋"]);
    await api.as(demo.adminId).messageService.postMessage({
      id: crypto.randomUUID(),
      chatId: demo.chatId,
      content: "Anybody here?",
    });
    await expect(titles).toContainText(["Welcome 👋", "New plans", "Older plans"]);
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

  test("one that can't be made says why, and can be tried again", async ({ api, open }) => {
    const page = await open("user", "/chats");
    await page.getByRole("button", { name: "New Chat" }).click();
    const form = page.getByRole("dialog", { name: "Create New Chat" });
    await form.getByRole("textbox", { name: "Chat Title" }).fill("Weekend");
    api.refuseNext("createChat");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(form.getByText("Something went wrong. Try again.")).toBeVisible();
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
  });
});
