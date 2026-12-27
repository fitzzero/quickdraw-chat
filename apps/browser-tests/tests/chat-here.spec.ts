// One chat as the experimental app has it. What both apps do there is in chat.spec.ts, and this is
// the rest.

import type { Locator, Page } from "playwright/test";
import { STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { main, menu, say, staysPut, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

const SEEDED = "Sign in as any of us through the mock OAuth picker on the login page.";

/** Holds what the server answers to these calls, on the next page that this one loads. */
async function holdAnswers(page: Page, method: string): Promise<{ readonly letGo: () => void }> {
  const line = { isHeld: true, held: [] as (() => void)[], asked: new Set<string>() };
  await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const text = message.toString();
      const id = /^42(?<id>\d+)\[/u.exec(text)?.groups?.id;
      if (id !== undefined && text.includes(method)) line.asked.add(id);
      server.send(message);
    });
    server.onMessage((message) => {
      const id = /^43(?<id>\d+)\[/u.exec(message.toString())?.groups?.id ?? "";
      const go = (): void => {
        socket.send(message);
      };
      // The message itself comes to everybody in the chat, and that's held with the answer
      const isMeant =
        line.asked.has(id) || (line.asked.size > 0 && /"qd:c"/u.test(message.toString()));
      if (line.isHeld && isMeant) line.held.push(go);
      else go();
    });
  });
  return {
    letGo: () => {
      line.isHeld = false;
      for (const go of line.held) go();
    },
  };
}

test("the bar and the tab say what it's called, also when somebody gives it another name", async ({
  api,
  demo,
  open,
}) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  const title = page.getByRole("heading", { name: "Welcome 👋" });
  await expect(title).toBeVisible();
  await expect(page).toHaveTitle("Welcome 👋");
  await api.as(demo.adminId).chatService.updateTitle({ id: demo.chatId, title: "Release day" });
  await expect(page.getByRole("heading", { name: "Release day" })).toBeVisible();
  await expect(page).toHaveTitle("Release day");
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await expect(page).toHaveTitle("Your Chats");
  await expect(page.getByRole("heading", { name: "Release day" })).toBeHidden();
});

test("signed out, one reads that, signs in, and is in the chat", async ({ app, demo, open }) => {
  const path = `/chats/${demo.chatId}`;
  const page = await open(null, path);
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await main(page).getByRole("link", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(app, path));
  await expect(page.getByText(SEEDED)).toBeVisible();
});

test("a session that ends elsewhere takes the chat along, and its name", async ({ demo, open }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  await expect(page.getByText(SEEDED)).toBeVisible();
  const account = await open("user", "/nowhere");
  await account.goto(addressOf(STANDARD, "/account"));
  await account.getByRole("button", { name: "Sign Out All Devices" }).click();
  await account.getByRole("dialog").getByRole("button", { name: "Sign Out All Devices" }).click();
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await expect(page).toHaveTitle("Chat");
  await expect(page.getByText("Welcome 👋")).toBeHidden();
});

test("what I send is there at once, and nothing moves when the server has it", async ({
  app,
  open,
  rows,
}) => {
  const id = await rows.chat("Weekend", { user: "Read" });
  const page = await open("user", "/nowhere");
  const { letGo } = await holdAnswers(page, "postMessage");
  await page.goto(addressOf(app, `/chats/${id}`));
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("I'll bring the lamps");
  await field.press("Enter");
  const words = page.getByText("I'll bring the lamps");
  await expect(words).toBeVisible();
  await expect(page.getByText("Sending…")).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  // The next one waits for it
  await field.fill("And a cake");
  await expect(page.getByRole("button", { name: "Send message" })).toBeDisabled();
  await staysPut(words, async () => {
    letGo();
    await expect(page.getByText("Sending…")).toBeHidden();
  });
  await expect(words).toHaveCount(1);
  await field.press("Enter");
  await expect(page.getByText("And a cake")).toBeVisible();
});

test("what I had begun to write is still there when I come back", async ({ demo, open }) => {
  const page = await open("user", `/chats/${demo.chatId}`);
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("On Saturday I");
  // Whoever wants a new line isn't done yet
  await field.press("Shift+Enter");
  await expect(field).toHaveValue("On Saturday I");
  await menu(page, "Chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await main(page).getByRole("link", { name: "Welcome 👋" }).click();
  await expect(field).toHaveValue("On Saturday I");
  await say(page, "On Saturday I can");
  await expect(page.getByText("On Saturday I can")).toBeVisible();
  await expect(field).toHaveValue("");
});

test("whoever writes several messages in a row is named once, at the first one that is there", async ({
  api,
  demo,
  open,
  rows,
}) => {
  const chatId = await rows.chat("Weekend", { admin: "Admin", moderator: "Read", user: "Read" });
  const { messageService } = api.as(demo.moderatorId);
  const first = crypto.randomUUID();
  await messageService.postMessage({ id: first, chatId, content: "The lamps are here" });
  await messageService.postMessage({ chatId, content: "And the cable" });
  await api.as(demo.adminId).messageService.postMessage({ chatId, content: "Great" });
  const page = await open("user", `/chats/${chatId}`);
  const [lamps, cable, great] = ["The lamps are here", "And the cable", "Great"].map((words) =>
    page.getByText(words, { exact: true }),
  );
  const [moderator, admin] = ["Demo Moderator", "Demo Admin"].map((name) =>
    main(page).getByText(name),
  );
  await expect(great).toBeVisible();
  // `getByText` finds one of each, or it fails
  const inOrder = async (...all: readonly Locator[]): Promise<void> => {
    const tops: number[] = [];
    for (const one of all) tops.push(await topOf(one));
    expect(tops).toEqual([...tops].sort((one, other) => one - other));
  };
  await inOrder(moderator, lamps, cable, admin, great);
  await messageService.deleteMessage({ id: first });
  await expect(lamps).toBeHidden();
  await inOrder(moderator, cable, admin, great);
});
