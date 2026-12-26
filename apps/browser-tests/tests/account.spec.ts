import { describePage, expect, test } from "../fixtures.js";
import { main } from "../steps.js";

describePage("/account", "my account", () => {
  test("shows who I am, and signs out every device at once", async ({ open }) => {
    const [page, elsewhere] = await Promise.all([
      open("user", "/account"),
      open("user", "/account"),
    ]);
    await expect(main(page).getByText("user@demo.local")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Dark Mode" })).toBeChecked();
    await expect(elsewhere.getByRole("heading", { name: "Account Settings" })).toBeVisible();
    await page.getByRole("button", { name: "Sign Out All Devices" }).click();
    const question = page.getByRole("dialog", { name: "Sign out all devices?" });
    await question.getByRole("button", { name: "Sign Out All Devices" }).click();
    await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
    await expect(elsewhere.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  });
});
