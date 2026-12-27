// What stands beside a chat, as the experimental app has it. What both apps do there is in
// chat.spec.ts, and this is the rest.

import type { Locator, Page } from "playwright/test";
import { expect, test } from "../fixtures.js";
import { details, main, menu } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

const button = (page: Page, name: string): Locator => page.getByRole("button", { name });
const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 0) < 900;

test("whoever may do more sees the buttons for it at once, and loses them the same way", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Read" });
  const page = await open("user", `/chats/${id}`);
  // Also after another chat, whose members the server tells instead
  await expect(page.getByRole("heading", { name: "Plans", level: 1 })).toBeVisible();
  await menu(page, "Welcome 👋");
  await expect(page.getByRole("heading", { name: "Welcome 👋", level: 1 })).toBeVisible();
  await menu(page, "Plans");
  await expect(page.getByRole("heading", { name: "Plans", level: 1 })).toBeVisible();
  await details(page, page.getByText("Members", { exact: true }));
  const [rename, remove] = [button(page, "Rename chat"), button(page, "Delete Chat")];
  const username = page.getByRole("textbox", { name: "Username" });
  await expect(rename).toBeHidden();
  const may = async (level: "Read" | "Moderate" | "Admin"): Promise<void> => {
    const { chatService } = api.as(demo.adminId);
    await chatService.inviteUser({ id, userId: demo.userId, level });
  };
  await may("Moderate");
  await expect(rename).toBeVisible();
  await expect(username).toBeVisible();
  await expect(remove).toBeHidden();
  await may("Admin");
  await expect(remove).toBeVisible();
  await expect(button(page, "Remove Demo Admin")).toBeVisible();
  await may("Read");
  for (const gone of [rename, username, remove, button(page, "Remove Demo Admin")]) {
    await expect(gone).toBeHidden();
  }
});

test("nothing happens until one has said yes", async ({ open, rows }) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Read" });
  const page = await open("admin", `/chats/${id}`);
  const remove = button(page, "Remove Demo User");
  await details(page, remove);
  const question = page.getByRole("dialog", { name: "Remove this member?" });
  await remove.click();
  await expect(question.getByText("Are you sure you want to remove Demo User")).toBeVisible();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  await button(page, "Delete Chat").click();
  await expect(page.getByRole("dialog", { name: "Delete this chat?" })).toBeVisible();
  // Beside it
  await page.mouse.click(4, 4);
  await expect(page.getByRole("dialog", { name: "Delete this chat?" })).toBeHidden();
  await expect(remove).toBeVisible();
});

test("a question goes when somebody else has done it, or one may not do it any more", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Admin" });
  const page = await open("user", `/chats/${id}`);
  const remove = button(page, "Delete Chat");
  await details(page, remove);
  const question = page.getByRole("dialog", { name: "Delete this chat?" });
  await remove.click();
  await expect(question).toBeVisible();
  const { chatService } = api.as(demo.adminId);
  await chatService.inviteUser({ id, userId: demo.userId, level: "Read" });
  await expect(question).toBeHidden();
  await chatService.inviteUser({ id, userId: demo.userId, level: "Admin" });
  await remove.click();
  await expect(question).toBeVisible();
  await chatService.deleteChat({ id });
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  await expect(question).toBeHidden();
});

test("what the server refuses says why, where one has done it", async ({ api, open, rows }) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Read" });
  const page = await open("admin", `/chats/${id}`);
  const rename = button(page, "Rename chat");
  await details(page, rename);
  api.refuseNext("updateTitle");
  await rename.click();
  const title = page.getByRole("textbox", { name: "Chat Title" });
  await title.fill("Lake");
  await title.press("Enter");
  await expect(page.getByText("Not renamed: Something went wrong. Try again.")).toBeVisible();
  await rename.click();
  await expect(page.getByText("Not renamed")).toBeHidden();
  await expect(title).toHaveValue("Plans");
  await title.press("Enter");
  const username = page.getByRole("textbox", { name: "Username" });
  await username.fill("Nobody Here");
  await username.press("Enter");
  await expect(page.getByText("User not found")).toBeVisible();
  // It goes with the next letter
  await username.press("Backspace");
  await expect(page.getByText("User not found")).toBeHidden();
  api.refuseNext("removeUser");
  await button(page, "Remove Demo User").click();
  await button(page, "Confirm").click();
  await expect(page.getByRole("dialog", { name: "Remove this member?" })).toBeHidden();
  await expect(page.getByText("Something went wrong. Try again.")).toBeVisible();
  await expect(button(page, "Remove Demo User")).toBeVisible();
});

test("a new name: one can type at once, Enter or going elsewhere keeps it, and Escape doesn't", async ({
  open,
  rows,
}) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Read" });
  const page = await open("admin", "/chats");
  await main(page).getByRole("link", { name: "Plans" }).click();
  const rename = button(page, "Rename chat");
  const field = page.getByRole("textbox", { name: "Chat Title" });
  // The one in the bar has another level
  const inTheDetails = (name: string): Locator => page.getByRole("heading", { name, level: 2 });
  await details(page, rename);

  await rename.click();
  await expect(field).toBeFocused();
  // All of it is marked
  await page.keyboard.type("Lake");
  await expect(field).toHaveValue("Lake");
  await page.keyboard.press("Escape");
  await expect(field).toBeHidden();
  await expect(rename).toBeFocused();
  await expect(inTheDetails("Plans")).toBeVisible();

  await page.keyboard.press("Enter");
  await page.keyboard.type("Lake");
  await page.keyboard.press("Enter");
  await expect(rename).toBeFocused();
  await expect(inTheDetails("Lake")).toBeVisible();

  await rename.click();
  await page.keyboard.type("Sea");
  await page.getByText("Members", { exact: true }).click();
  await expect(field).toBeHidden();
  await expect(inTheDetails("Sea")).toBeVisible();

  // These take the field away as well
  await rename.click();
  await page.keyboard.type("Hills");
  if (isPhone(page)) await button(page, "Close").click();
  else await page.goBack();
  const other = await open("user", `/chats/${id}`);
  await expect(other.getByRole("heading", { name: "Hills", level: 1 })).toBeVisible();
});

test("members that didn't load say so, and Retry loads them", async ({ api, open, rows }) => {
  const id = await rows.chat("Plans", { admin: "Admin", user: "Read" });
  api.refuseNext("getChatMembers");
  const page = await open("user", `/chats/${id}`);
  const failed = page.getByText("Members not loaded: Something went wrong. Try again.");
  await details(page, failed);
  await button(page, "Retry").click();
  await expect(page.getByText("Demo Admin", { exact: true })).toBeVisible();
  await expect(failed).toBeHidden();
});

test("on a phone and in a narrow window, it slides over the chat and goes again", async ({
  demo,
  isMobile,
  open,
}) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  const pane = page.getByRole("dialog", { name: "Details" });
  const about = button(page, "Details");
  if (!isMobile) {
    await expect(page.getByText("Members", { exact: true })).toBeVisible();
    await expect(about).toBeHidden();
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.getByText("Members", { exact: true })).toBeHidden();
  }
  const ways = [
    () => pane.getByRole("button", { name: "Close" }).click(),
    () => page.keyboard.press("Escape"),
    // Beside it
    () => page.mouse.click(8, 400),
    async () => {
      await page.goBack();
    },
  ];
  for (const away of ways) {
    await about.click();
    await expect(pane.getByText("Members", { exact: true })).toBeVisible();
    await away();
    await expect(pane).toBeHidden();
  }
});
