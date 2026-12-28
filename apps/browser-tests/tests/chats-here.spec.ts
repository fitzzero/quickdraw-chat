// The list of chats as the experimental app has it. What both apps do there is in chats.spec.ts, and
// this is the rest.

import { STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { holdAnswers } from "../pages-steps.js";
import { main, menu, staysPut } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

test("signed out, one reads that, signs in, and is back at the list", async ({ app, open }) => {
  const page = await open(null, "/chats");
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await main(page).getByRole("link", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(app, "/chats"));
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
});

test("a session that ends elsewhere takes the list along", async ({ open }) => {
  const page = await open("user", "/chats");
  const welcome = main(page).getByRole("link", { name: "Welcome 👋" });
  await expect(welcome).toBeVisible();
  const account = await open("user", "/nowhere");
  await account.goto(addressOf(STANDARD, "/account"));
  await account.getByRole("button", { name: "Sign Out All Devices" }).click();
  await account.getByRole("dialog").getByRole("button", { name: "Sign Out All Devices" }).click();
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await expect(welcome).toBeHidden();
});

test("two Enters make one chat, and the dialog begins anew the next time", async ({ open }) => {
  const page = await open("user", "/chats");
  await page.getByRole("button", { name: "New Chat" }).click();
  await expect(page.getByRole("textbox", { name: "Chat Title" })).toBeFocused();
  await page.keyboard.type("Weekend");
  // The second one comes before the server has answered the first
  await Promise.all([page.keyboard.press("Enter"), page.keyboard.press("Enter")]);
  await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
  await menu(page, "Chats");
  await expect(main(page).getByRole("link", { name: "Weekend" })).toHaveCount(1);
  await page.getByRole("button", { name: "New Chat" }).click();
  await expect(page.getByRole("textbox", { name: "Chat Title" })).toHaveValue("");
});

test("whoever closes the dialog stays at the list, also when the new chat comes after that", async ({
  app,
  open,
}) => {
  const page = await open("user", "/nowhere");
  const { letGo } = await holdAnswers(page, "createChat");
  await page.goto(addressOf(app, "/chats"));
  await page.getByRole("button", { name: "New Chat" }).click();
  await page.keyboard.type("Weekend");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  letGo();
  await expect(main(page).getByRole("link", { name: "Weekend" })).toBeVisible();
  await expect(page).toHaveURL(addressOf(app, "/chats"));
});

test("whoever comes back from a chat is where they left the list", async ({ open, rows }) => {
  for (let number = 1; number <= 40; number += 1) {
    await rows.chat(`Talk ${String(number).padStart(2, "0")}`, { user: "Read" });
  }
  const page = await open("user", "/chats");
  // The newest come first
  const talk = main(page).getByRole("link", { name: "Talk 05" });
  await talk.scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { name: "Your Chats" })).not.toBeInViewport();
  await staysPut(talk, async () => {
    await talk.click();
    await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
    // A chat can come toward the mouse, so that's elsewhere by then
    await page.mouse.move(0, 0);
    await page.goBack();
    await expect(talk).toBeVisible();
  });
});
