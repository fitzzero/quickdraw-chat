import { describePage, expect, test } from "../fixtures.js";
import { main } from "../steps.js";

describePage("/account", "my account", () => {
  test("shows who I am, and signs out every device at once", async ({ open }) => {
    const [page, elsewhere] = await Promise.all([
      open("user", "/account"),
      open("user", "/account"),
    ]);
    await expect(main(page).getByText("user@demo.local")).toBeVisible();
    await expect(elsewhere.getByRole("heading", { name: "Account Settings" })).toBeVisible();
    await page.getByRole("button", { name: "Sign Out All Devices" }).click();
    const question = page.getByRole("dialog", { name: "Sign out all devices?" });
    await question.getByRole("button", { name: "Sign Out All Devices" }).click();
    await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
    await expect(elsewhere.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  });

  test("it's always dark, and nobody can switch that off", async ({
    // ── quickdraw-experimental:start ──
    app,
    look,
    // ── quickdraw-experimental:end ──
    open,
  }) => {
    // ── quickdraw-experimental:start ──
    test.skip(app.name === "experimental" && look === "bones", "it has a day, too (mine-here)");
    // ── quickdraw-experimental:end ──
    const page = await open("user", "/account");
    const dark = page.getByRole("switch", { name: "Dark Mode" });
    await expect(dark).toBeChecked();
    await expect(dark).toBeDisabled();
  });
});
