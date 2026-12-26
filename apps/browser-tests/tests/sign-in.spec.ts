import { addressOf, describePage, expect, test } from "../fixtures.js";
import { main, menu, userMenu } from "../steps.js";

describePage(["/auth/login", "/chats"], "signing in and out", () => {
  test("in as a demo user, from a page that asks for it, and out again", async ({ app, open }) => {
    const page = await open(null, "/chats");
    await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
    await main(page).getByRole("link", { name: "Sign In" }).click();
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo Moderator" }).click();
    await menu(page, "Chats");
    await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();

    await userMenu(page, "Demo Moderator", "Sign Out");
    await expect(page).toHaveURL(addressOf(app, "/"));
    await page.goto(addressOf(app, "/chats"));
    await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  });
});

describePage("/auth/login", "when it fails", () => {
  test("a sign-in that was called off says so", async ({ open }) => {
    const page = await open(null, "/auth/login?error=denied");
    await expect(page.getByText("Authentication was cancelled")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
  });

  test("a server that doesn't answer: the page says so, and Try again asks it again", async ({
    api,
    open,
  }) => {
    await api.stop();
    const page = await open(null, "/auth/login");
    await expect(
      page.getByText("Couldn't reach the server to load the ways to sign in."),
    ).toBeVisible({ timeout: 10_000 });
    await api.start();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
  });
});
