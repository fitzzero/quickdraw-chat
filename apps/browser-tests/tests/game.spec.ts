import { describePage, expect, test } from "../fixtures.js";
import { webUrl } from "../apps.js";

describePage("/game", "playing", () => {
  test("two players through a whole session: a death, a restart of the server, a party", async ({
    api,
    browser,
    demo,
    isMobile,
  }) => {
    test.skip(isMobile, "the probe steers, so the screen makes no difference");
    test.slow();
    const { playSession } = await import("../game/session.js");
    await playSession({ server: api, browser, webUrl: webUrl(), hostUserId: demo.userId });
  });

  test("a page hosts a party, and whoever joins by its code sees its snake", async ({
    api,
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "the probe steers, so the screen makes no difference");
    test.slow();
    expect(api.port).toBeGreaterThan(0);
    const { playHostedParty } = await import("../game/party.js");
    await playHostedParty(browser, webUrl());
  });

  test("a guest's name that the server refuses: the dialog says which letters work", async ({
    open,
  }) => {
    const page = await open(null, "/game");
    const name = page.getByRole("textbox", { name: "Snake name" });
    await name.fill("Max!");
    await page.getByRole("button", { name: "Play as guest" }).click();
    await expect(
      page.getByText("Use only letters, numbers, spaces and - _ . ' in the name."),
    ).toBeVisible();
    await name.fill("Max");
    await page.getByRole("button", { name: "Play as guest" }).click();
    await expect(name).toBeHidden({ timeout: 15_000 });
  });
});

describePage(["/game", "/auth/login"], "signing in from the game", () => {
  test("leads back to it", async ({ open }) => {
    const page = await open(null, "/game");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Continue as demo user" }).click();
    await page.getByRole("link", { name: "Demo User" }).click();
    await expect(page.getByRole("button", { name: "Host a party" })).toBeVisible({
      timeout: 15_000,
    });
  });
});

describePage("/scores", "the best runs", () => {
  test("in order, the longest first", async ({ open, rows }) => {
    await rows.scores({ user: 40, admin: 90 });
    const page = await open("user", "/scores");
    const runs = page.getByRole("row", { name: "Demo" });
    await expect(runs).toContainText(["1", "2"]);
    await expect(runs).toContainText(["Demo Admin", "Demo User"]);
    await expect(runs).toContainText(["90", "40"]);
  });

  test("nobody played yet", async ({ open }) => {
    const page = await open(null, "/scores");
    await expect(page.getByText("No scores yet — go play!")).toBeVisible();
  });
});
