import type { Page } from "playwright/test";
import { addressOf, describePage, expect, test } from "../fixtures.js";
import { main, menu, staysPut } from "../steps.js";

describePage("/admin", "who may enter", () => {
  test("nobody without a right", async ({ open }) => {
    const page = await open("user", "/admin");
    await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();
    await page.getByRole("link", { name: "Go Home" }).click();
    await expect(page).toHaveURL(addressOf("/"));
  });
});

describePage("/admin", "its home", () => {
  test("has a card for each service, which leads to its page", async ({ open }) => {
    const page = await open("admin", "/admin");
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    const cards = main(page).getByRole("link", { name: "Manage entries" });
    for (const name of ["Chats", "Documents", "Messages", "Push Subscriptions", "Users"]) {
      await expect(cards.filter({ hasText: name })).toHaveCount(1);
    }
    await cards.filter({ hasText: "Users" }).click();
    await expect(page).toHaveURL(addressOf("/admin/userService"));
  });

  test("has the services in its menu, and a way back to the app", async ({ open }) => {
    const page = await open("admin", "/admin");
    await menu(page, "Documents");
    await expect(page).toHaveURL(addressOf("/admin/documentService"));
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    await menu(page, "Back to App");
    await expect(page).toHaveURL(addressOf("/"));
  });
});

describePage(["/admin", "/admin/[serviceName]"], "one right", () => {
  test("leads straight to its page", async ({ open, rows }) => {
    const keeper = await rows.user("Chat Keeper", { chatService: "Admin" });
    const page = await open({ id: keeper }, "/admin");
    await expect(page.getByRole("heading", { name: "Chats", level: 1 })).toBeVisible();
  });

  test("given to somebody, works for them at once", async ({ open }) => {
    const [page, other] = await Promise.all([
      open("admin", "/admin/userService"),
      open("user", "/admin"),
    ]);
    await expect(other.getByRole("heading", { name: "Access Denied" })).toBeVisible();
    await page.getByRole("row", { name: "user@demo.local" }).click();
    await page.getByRole("combobox", { name: "Chats" }).click();
    await page.getByRole("option", { name: "Admin" }).click();
    await page.getByRole("button", { name: "Save Access" }).click();
    await expect(other.getByRole("heading", { name: "Chats", level: 1 })).toBeVisible();
  });
});

describePage(["/admin/[serviceName]", "/chats/[chatId]"], "what people see of it", () => {
  test("a chat renamed here has its new title in the chat at once", async ({ open, seeded }) => {
    const [page, member] = await Promise.all([
      open("admin", "/admin/chatService"),
      open("user", `/chats/${seeded.chatId}`),
    ]);
    await page.getByRole("row", { name: "Welcome 👋" }).click();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("textbox", { name: "Title" }).fill("Lobby");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(member.getByRole("banner").getByText("Lobby")).toBeVisible();
  });

  test("a message deleted here leaves the chat at once", async ({ open, seeded }) => {
    const [page, member] = await Promise.all([
      open("admin", "/admin/messageService"),
      open("user", `/chats/${seeded.chatId}`),
    ]);
    const message = "Open two browsers with different demo users";
    await expect(member.getByText(message)).toBeVisible();
    await page.getByRole("row", { name: message }).click();
    await deleteSelected(page);
    await expect(member.getByText(message)).toHaveCount(0);
    await expect(page.getByRole("row", { name: message })).toHaveCount(0);
  });
});

describePage("/admin/[serviceName]", "a table of rows", () => {
  test("pages: how many rows, the next page, and back when its last row goes", async ({
    open,
    rows,
  }) => {
    await rows.documents(Array.from({ length: 20 }, (_, index) => `Draft ${String(index + 1)}`));
    const page = await open("admin", "/admin/documentService");
    await expect(page.getByText("1–20 of 21")).toBeVisible();
    await page.getByRole("button", { name: "Go to next page" }).click();
    await expect(page.getByText("21–21 of 21")).toBeVisible();
    await page.getByRole("row", { name: "Getting started" }).click();
    await deleteSelected(page);
    await expect(page.getByText("1–20 of 20")).toBeVisible();
    await page.getByRole("combobox", { name: "Rows per page" }).click();
    await page.getByRole("option", { name: "10" }).click();
    await expect(page.getByText("1–10 of 20")).toBeVisible();
  });

  test("a head sorts the rows, up and then down", async ({ open }) => {
    const page = await open("admin", "/admin/userService");
    const people = page.getByRole("row", { name: "@demo.local" });
    await page.getByRole("columnheader", { name: "Name" }).getByRole("button").click();
    await expect(people).toContainText(["Demo Admin", "Demo Moderator", "Demo User"]);
    await page.getByRole("columnheader", { name: "Name" }).getByRole("button").click();
    await expect(people).toContainText(["Demo User", "Demo Moderator", "Demo Admin"]);
  });

  test("the details stay beside a long one", async ({ isMobile, open, rows }) => {
    test.skip(isMobile, "a phone shows them over the table");
    const drafts = Array.from({ length: 40 }, (_, index) => String(index + 1).padStart(2, "0"));
    await rows.documents(drafts.map((number) => `Draft ${number}`));
    const page = await open("admin", "/admin/documentService");
    await page.getByRole("columnheader", { name: "Title" }).getByRole("button").click();
    await page.getByRole("combobox", { name: "Rows per page" }).click();
    await page.getByRole("option", { name: "50" }).click();
    await page.getByRole("row", { name: "Draft 01" }).click();
    const last = page.getByRole("row", { name: "Draft 40" });
    await expect(last).not.toBeInViewport();
    await staysPut(page.getByRole("button", { name: "Delete" }), () =>
      last.scrollIntoViewIfNeeded(),
    );
  });

  test("a new entry shows in the table; chats offer none", async ({ open }) => {
    const page = await open("admin", "/admin/userService");
    await page.getByRole("button", { name: "Add New" }).click();
    const form = page.getByRole("dialog", { name: "Create New Entry" });
    await form.getByRole("textbox", { name: "Email" }).fill("new@demo.local");
    await form.getByRole("textbox", { name: "Name" }).fill("New Person");
    await form.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("row", { name: "New Person" })).toBeVisible();
    await page.goto(addressOf("/admin/chatService"));
    await expect(page.getByRole("row", { name: "Welcome 👋" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add New" })).toHaveCount(0);
  });

  test("a refused change says why, and what I typed stays", async ({ open, server }) => {
    const page = await open("admin", "/admin/chatService");
    await page.getByRole("row", { name: "Welcome 👋" }).click();
    await page.getByRole("button", { name: "Edit" }).click();
    const title = page.getByRole("textbox", { name: "Title" });
    await title.fill("Lobby");
    server.refuseNext("adminUpdate");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Something went wrong. Try again.")).toBeVisible();
    await expect(title).toHaveValue("Lobby");
  });

  test("a service that doesn't exist says so", async ({ open }) => {
    const page = await open("admin", "/admin/nothingService");
    await expect(page.getByText("Service not found")).toBeVisible();
  });
});

describePage("/admin/[serviceName]", "somebody's rights", () => {
  test("come with Try again when they didn't load, and what I typed stays", async ({
    open,
    server,
  }) => {
    const page = await open("admin", "/admin/userService");
    const row = page.getByRole("row", { name: "user@demo.local" });
    await expect(row).toBeVisible();
    const mend = server.failRows("when asked");
    await row.click();
    await expect(page.getByText("Couldn't load this user's rights")).toBeVisible();
    await page.getByRole("button", { name: "Edit" }).click();
    const name = page.getByRole("textbox", { name: "Name" });
    await name.fill("Robin");
    mend();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("combobox", { name: "Chats" })).toBeVisible();
    await expect(name).toHaveValue("Robin");
  });
});

async function deleteSelected(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Delete" }).click();
  const question = page.getByRole("dialog", { name: "Delete this entry?" });
  await question.getByRole("button", { name: "Delete" }).click();
}
