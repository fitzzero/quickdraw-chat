import { describePage, expect, test } from "../fixtures.js";
import { again, main } from "../steps.js";

describePage("/", "the landing page", () => {
  test("a feature opens its code, and Escape closes it", async ({ open }) => {
    const page = await open(null, "/");
    const feature = main(page).getByRole("button", { name: "Admin" });
    const code = page.getByRole("dialog");
    await again(async (patience) => {
      if (await code.isVisible()) return;
      await feature.click({ timeout: patience });
      await expect(code).toBeVisible({ timeout: 2 * patience });
    });
    await expect(code.getByRole("link", { name: "View source on GitHub" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(code).toBeHidden();
  });
});
