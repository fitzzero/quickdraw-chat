import { describePage, expect, test } from "../fixtures.js";
import { details, main } from "../steps.js";

describePage(["/profile", "/chats/[chatId]"], "my name", () => {
  test("a taken name is refused, a new one shows here and in the chats of others", async ({
    demo,
    open,
  }) => {
    const page = await open("user", "/profile");
    await page.getByRole("button", { name: "Edit display name" }).click();
    const name = page.getByRole("textbox", { name: "Display name" });
    await name.fill("Demo Admin");
    await name.press("Enter");
    await expect(page.getByText("That name is already taken")).toBeVisible();
    await name.fill("Robin");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(main(page).getByRole("heading", { name: "Robin" })).toBeVisible();
    // known fault: a chat that is open already keeps the old name. Once it doesn't, open this one first
    const other = await open("admin", `/chats/${demo.chatId}`);
    await details(other, other.getByRole("button", { name: "Remove Robin" }));
  });
});

describePage("/profile", "my name", () => {
  test("Escape leaves it as it was", async ({ open }) => {
    const page = await open("user", "/profile");
    await page.getByRole("button", { name: "Edit display name" }).click();
    await page.getByRole("textbox", { name: "Display name" }).fill("Somebody");
    await page.keyboard.press("Escape");
    await expect(main(page).getByRole("heading", { name: "Demo User" })).toBeVisible();
  });
});
