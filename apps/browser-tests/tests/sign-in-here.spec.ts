// One signs in on a page of the quickdraw-ui app's own. What both apps do there is in
// sign-in.spec.ts, and this is the rest.

import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { main, menu, openMine } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does all of this");

/** The server has these ways to sign in, whatever it really has. */
async function offer(page: Page, ...names: readonly string[]): Promise<void> {
  const providers = names.map((name) => ({ id: name.toLowerCase(), name, kind: "oauth" }));
  await page.route(/\/auth\/providers$/u, (route) => {
    const origin = route.request().headers()["origin"] ?? "";
    const headers = { "access-control-allow-origin": origin };
    return route.fulfill({ json: { providers }, headers });
  });
}

/** Signs in as a demo person, on the page where one does that. */
async function signIn(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
}

test("without a page to go back to, it leads to the home page of this app", async ({ open }) => {
  const page = await open(null, "/auth/login");
  await expect(page).toHaveTitle("Sign In");
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf("/"));
  await openMine(page, "Demo User");
});

test("whoever signs in is back at once, and nothing of the standard app loads", async ({
  open,
}) => {
  const page = await open(null, "/profile");
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await main(page).getByRole("link", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf("/profile"));
  await expect(main(page).getByRole("heading", { name: "Demo User" })).toBeVisible();
  expect(asked).not.toContain("/auth/callback");
  expect(asked.filter((path) => path.startsWith("/_next/"))).toEqual([]);
});

test.describe("where a sign-in comes back to", () => {
  test("is the page where one was, with all of its address, and only once", async ({ open }) => {
    const page = await open(null, "/nowhere/at-all?from=mail#last");
    await menu(page, "Sign In");
    await expect(page).toHaveURL(addressOf("/auth/login"));
    await signIn(page);
    await expect(page).toHaveURL(addressOf("/nowhere/at-all?from=mail#last"));
    await openMine(page, "Demo User");
    // The next one knows nothing of that
    await page.context().clearCookies({ name: /session/u });
    await page.goto(addressOf("/auth/login"));
    await signIn(page);
    await expect(page).toHaveURL(addressOf("/"));
  });

  // The same as in apps/web/src/lib/auth.test.ts
  for (const kept of [
    "",
    "chats",
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/\t/example.com",
    "/\n/example.com",
    "/\r/example.com",
  ]) {
    test(`is the home page, and not ${JSON.stringify(kept)}`, async ({ open }) => {
      const page = await open(null, "/auth/login");
      // oxlint-disable-next-line project/by-role-and-name -- once, and not again on each page after it
      await page.evaluate((path) => {
        sessionStorage.setItem("returnTo", path);
      }, kept);
      await signIn(page);
      await expect(page).toHaveURL(addressOf("/"));
    });
  }
});

test("whoever is signed in already goes on to where they wanted to", async ({ open }) => {
  const page = await open("user");
  await page.addInitScript({
    content: `sessionStorage.setItem("returnTo", "/nowhere/at-all")`,
  });
  await page.goto(addressOf("/auth/login"));
  await expect(page).toHaveURL(addressOf("/nowhere/at-all"));
  // Another site isn't where somebody wanted to go
  await page.addInitScript({ content: `sessionStorage.setItem("returnTo", "//example.com")` });
  await page.goto(addressOf("/auth/login"));
  await expect(page).toHaveURL(addressOf("/"));
});

// ── quickdraw-game:start ──
test("a guest of the game can still sign in", async ({ open, rows }) => {
  const page = await open({ id: await rows.guest("Max") }, "/auth/login");
  await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
});
// ── quickdraw-game:end ──

test("each way in leads to the server, with this site as the way back", async ({ open }) => {
  const page = await open(null);
  await offer(page, "Google", "GitHub");
  await page.goto(addressOf("/auth/login?error=failed"));
  await expect(page.getByText("Authentication failed. Please try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeHidden();
  await page.route(/\/auth\/github\/start/u, (route) => route.fulfill({ body: "GitHub" }));
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(page.getByText("GitHub")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(addressOf("/"));
});

test("whoever calls it off at the provider is on this app's page again, and signs in from there", async ({
  open,
}) => {
  const page = await open(null, "/nowhere");
  await menu(page, "Sign In");
  await expect(page).toHaveURL(addressOf("/auth/login"));
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await expect(page.getByRole("link", { name: "Demo User" })).toBeVisible();
  // What a provider does when somebody presses "Cancel" there. The demo's has no such button
  const asked = new URL(page.url()).searchParams;
  const answer = new URL(asked.get("redirect_uri") ?? "");
  answer.search = new URLSearchParams({
    error: "access_denied",
    state: asked.get("state") ?? "",
  }).toString();
  await page.goto(answer.href);
  await expect(page).toHaveURL(addressOf("/auth/login?error=denied"));
  await expect(page.getByText("Authentication was cancelled")).toBeVisible();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf("/nowhere"));
});

for (const [what, title] of [
  ["a board", "Shop"],
  ["the list of boards", "Boards"],
] as const) {
  test(`${what} is there again once somebody has signed in again in another window`, async ({
    open,
    rows,
  }) => {
    const id = await rows.board("Shop", { user: "Moderate" });
    const page = await open("user", what === "a board" ? `/board/${id}` : "/board");
    const isThere = page.getByRole("heading", { name: title, exact: true });
    await expect(isThere).toBeVisible();
    const other = await page.context().newPage();
    await other.goto(addressOf("/account"));
    await other.getByRole("button", { name: "Sign Out All Devices" }).click();
    const question = other.getByRole("dialog");
    await question.getByRole("button", { name: "Sign Out All Devices" }).click();
    await expect(page.getByText("You are signed out.")).toBeVisible();
    await expect(other).toHaveURL(addressOf("/auth/login"));
    await signIn(other);
    await expect(other).toHaveURL(addressOf("/"));
    // oxlint-disable-next-line project/by-role-and-name -- for Playwright, each window always has the focus
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(isThere).toBeVisible();
    await expect(page.getByText("You are signed out.")).toBeHidden();
  });
}

test("a server without any way in says so", async ({ open }) => {
  const page = await open(null);
  await offer(page);
  await page.goto(addressOf("/auth/login"));
  await expect(page.getByRole("heading", { name: "No way to sign in yet" })).toBeVisible();
});
