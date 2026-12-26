import type { Locator } from "playwright/test";
import { describePage, expect, test } from "../fixtures.js";
import { details, main, say } from "../steps.js";

const SEEDED = "Sign in as any of us through the mock OAuth picker on the login page.";

describePage("/chats/[chatId]", "two people in one chat", () => {
  test("a message shows for both at once, with its line breaks", async ({ demo, open }) => {
    const path = `/chats/${demo.chatId}`;
    const [ada, bo] = await Promise.all([open("admin", path), open("user", path)]);
    const field = ada.getByRole("textbox", { name: "Message" });
    await field.fill("One line");
    await field.press("Shift+Enter");
    await field.pressSequentially("and another");
    await field.press("Enter");
    await expect(bo.getByText("One line\nand another")).toBeVisible();
    await expect(ada.getByText("One line\nand another")).toBeVisible();
    await expect(field).toHaveValue("");
    await say(bo, "I see it");
    await expect(ada.getByText("I see it")).toBeVisible();
  });

  test("a new title shows for both", async ({ demo, open }) => {
    const path = `/chats/${demo.chatId}`;
    const [ada, bo] = await Promise.all([open("admin", path), open("user", path)]);
    const rename = ada.getByRole("button", { name: "Rename chat" });
    await details(ada, rename);
    await rename.click();
    await ada.getByRole("textbox", { name: "Chat Title" }).fill("Release day");
    await ada.keyboard.press("Enter");
    await expect(rename).toBeVisible();
    // the bar names the chat, on every screen
    await expect(bo.getByRole("banner").getByText("Release day")).toBeVisible();
  });

  test("somebody invited can write at once, and somebody removed is shut out at once", async ({
    open,
    rows,
  }) => {
    const id = await rows.chat("Plans", { admin: "Admin" });
    const ada = await open("admin", `/chats/${id}`);
    const username = ada.getByRole("textbox", { name: "Username" });
    await details(ada, username);
    await username.fill("Nobody Here");
    await username.press("Enter");
    await expect(ada.getByText("User not found")).toBeVisible();
    await username.fill("Demo User");
    await username.press("Enter");
    const remove = ada.getByRole("button", { name: "Remove Demo User" });
    await expect(remove).toBeVisible();

    const bo = await open("user", `/chats/${id}`);
    await say(bo, "Thanks!");
    await expect(bo.getByText("Thanks!")).toBeVisible();
    await remove.click();
    const question = ada.getByRole("dialog", { name: "Remove this member?" });
    await question.getByRole("button", { name: "Confirm" }).click();
    await expect(bo.getByRole("heading", { name: "Chat unavailable" })).toBeVisible();
    await expect(bo.getByText("Thanks!")).toHaveCount(0);
  });

  test("rights: a member only reads the details, a moderator renames and invites", async ({
    demo,
    open,
  }) => {
    const path = `/chats/${demo.chatId}`;
    const [member, moderator] = await Promise.all([open("user", path), open("moderator", path)]);
    await details(member, member.getByText("Members", { exact: true }));
    for (const button of ["Rename chat", "Delete Chat", "Remove Demo Moderator"]) {
      await expect(member.getByRole("button", { name: button })).toHaveCount(0);
    }
    await expect(member.getByRole("textbox", { name: "Username" })).toHaveCount(0);
    await details(moderator, moderator.getByRole("button", { name: "Rename chat" }));
    await expect(moderator.getByRole("textbox", { name: "Username" })).toBeVisible();
    await expect(moderator.getByRole("button", { name: "Remove Demo User" })).toBeVisible();
    await expect(moderator.getByRole("button", { name: "Delete Chat" })).toHaveCount(0);
  });
});

describePage("/chats/[chatId]", "when something fails", () => {
  test("a refused message stays and says why; Retry sends it once, Dismiss drops it", async ({
    api,
    demo,
    open,
  }) => {
    const page = await open("user", `/chats/${demo.chatId}`);
    await expect(page.getByText(SEEDED)).toBeVisible();
    api.refuseNext("postMessage");
    await say(page, "Will it arrive?");
    await expect(page.getByText("Not sent: Something went wrong. Try again.")).toBeVisible();
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("Not sent")).toHaveCount(0);
    await expect(page.getByText("Will it arrive?")).toHaveCount(1);
    api.refuseNext("postMessage");
    await say(page, "Never mind");
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByText("Never mind")).toHaveCount(0);
  });

  test("a chat that didn't load says so, and Try again loads it", async ({ api, demo, open }) => {
    const mend = api.failRows();
    const page = await open("admin", `/chats/${demo.chatId}`);
    await expect(page.getByRole("heading", { name: "Couldn't load this chat" })).toBeVisible();
    mend();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText(SEEDED)).toBeVisible();
  });

  test("the connection drops: the page says so, and catches up afterwards", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const page = await open("user", `/chats/${demo.chatId}`);
    const field = page.getByRole("textbox", { name: "Message" });
    await expect(field).toBeEnabled();
    await api.stop();
    await expect(page.getByText("Reconnecting…")).toBeVisible();
    await expect(field).toBeDisabled();
    await expect(page.getByText(SEEDED)).toBeVisible();
    await rows.messages(demo.chatId, "admin", ["Written meanwhile"]);
    await api.start();
    await expect(page.getByText("Written meanwhile")).toBeVisible({ timeout: 15_000 });
    await expect(field).toBeEnabled();
    await expect(page.getByText("Reconnecting…")).toBeHidden();
  });
});

describePage(["/chats/[chatId]", "/chats"], "back to the list", () => {
  test("a deleted chat is gone for both", async ({ demo, open }) => {
    const path = `/chats/${demo.chatId}`;
    const [ada, bo] = await Promise.all([open("admin", path), open("user", path)]);
    await expect(bo.getByText(SEEDED)).toBeVisible();
    const remove = ada.getByRole("button", { name: "Delete Chat" });
    await details(ada, remove);
    await remove.click();
    const question = ada.getByRole("dialog", { name: "Delete this chat?" });
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(ada.getByRole("heading", { name: "Your Chats" })).toBeVisible();
    await expect(main(ada).getByRole("link", { name: "Welcome 👋" })).toHaveCount(0);
    await expect(bo.getByText("Chat not found")).toBeVisible();
  });

  test("a chat of other people's shows nothing of itself", async ({ open, rows }) => {
    const id = await rows.chat("Secret plans", { moderator: "Admin" });
    const page = await open("user", `/chats/${id}`);
    await expect(page.getByRole("heading", { name: "Chat unavailable" })).toBeVisible();
    await expect(page.getByText("Secret plans")).toHaveCount(0);
    await expect(page.getByText("Members", { exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: "Back to Chats" }).click();
    await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  });
});

describePage("/chats/[chatId]", "a long talk", () => {
  const LINES = Array.from({ length: 70 }, (_, index) => `Line ${String(index + 1)}`);

  test("older messages come when I ask for them", async ({ open, rows }) => {
    const id = await rows.chat("A long talk", { user: "Read" });
    await rows.messages(id, "moderator", LINES);
    const page = await open("user", `/chats/${id}`);
    const older = page.getByRole("button", { name: "Load older messages" });
    await expect(page.getByText("Line 70", { exact: true })).toBeInViewport();
    await expect(page.getByText("Line 1", { exact: true })).toHaveCount(0);
    await older.click();
    await expect(page.getByText("Line 1", { exact: true })).toBeAttached();
    await expect(older).toHaveCount(0);
    // known fault: the list then stands at line 1. Once it keeps the place, line 21 is still in view
  });

  test("the list stays while I read, whoever writes or deletes, until I write myself", async ({
    api,
    demo,
    open,
    rows,
  }) => {
    const chatId = await rows.chat("A long talk", { admin: "Admin", user: "Read" });
    await rows.messages(chatId, "user", LINES);
    const page = await open("user", `/chats/${chatId}`);
    const last = page.getByText("Line 70", { exact: true });
    await expect(last).toBeInViewport();
    const read = page.getByText("Line 40", { exact: true });
    await read.scrollIntoViewIfNeeded();
    await expect(last).not.toBeInViewport();
    const { id } = await api.as(demo.adminId).messageService.postMessage({
      id: crypto.randomUUID(),
      chatId,
      content: "Somebody else",
    });
    await expect(page.getByText("Somebody else")).toBeAttached();
    await staysInView(read);
    // the one before it is my own, and I didn't write it now
    await api.as(demo.adminId).messageService.deleteMessage({ id });
    await expect(page.getByText("Somebody else")).toHaveCount(0);
    await staysInView(read);
    await say(page, "Now I write");
    await expect(page.getByText("Now I write")).toBeInViewport();
  });
});

/** Longer than a smooth scroll takes: what would go away has gone. */
async function staysInView(message: Locator): Promise<void> {
  const until = Date.now() + 700;
  while (Date.now() < until) await expect(message).toBeInViewport();
}
