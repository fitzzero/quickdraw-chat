// One signs in on a page of the experimental app's own. What both apps do there is in
// sign-in.spec.ts, and this is the rest.

import type { Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { openMine } from "../pages-steps.js";
import { menu } from "../steps.js";

test.skip(({ app }) => app.name !== "experimental", "only the experimental app does all of this");

/** The server has these ways to sign in, whatever it really has. */
async function offer(page: Page, ...names: readonly string[]): Promise<void> {
  const providers = names.map((name) => ({ id: name.toLowerCase(), name, kind: "oauth" }));
  await page.route(/\/auth\/providers$/u, (route) => {
    const origin = route.request().headers()["origin"] ?? "";
    const headers = { "access-control-allow-origin": origin };
    return route.fulfill({ json: { providers }, headers });
  });
  await page.reload();
}

test("without a page to go back to, it leads to the home page of this app", async ({
  app,
  open,
}) => {
  const page = await open(null, "/auth/login");
  await expect(page).toHaveTitle("Sign In");
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(app, "/"));
  await openMine(page, "Demo User");
});

test("whoever is signed in already goes on to where they wanted to", async ({ app, open }) => {
  const page = await open("user", "/nowhere");
  await page.addInitScript({
    content: `sessionStorage.setItem("returnTo", "/experimental/nowhere/at-all")`,
  });
  await page.goto(addressOf(app, "/auth/login"));
  await expect(page).toHaveURL(addressOf(app, "/nowhere/at-all"));
  // Another site isn't where somebody wanted to go
  await page.addInitScript({ content: `sessionStorage.setItem("returnTo", "//example.com")` });
  await page.goto(addressOf(app, "/auth/login"));
  await expect(page).toHaveURL(addressOf(app, "/"));
});

// ── quickdraw-game:start ──
test("a guest of the game can still sign in", async ({ open, rows }) => {
  const page = await open({ id: await rows.guest("Max") }, "/auth/login");
  await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeVisible();
});
// ── quickdraw-game:end ──

test("each way in leads to the server, with this site as the way back", async ({ app, open }) => {
  const page = await open(null, "/auth/login?error=failed");
  await offer(page, "Google", "GitHub");
  await expect(page.getByText("Authentication failed. Please try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue as demo user" })).toBeHidden();
  await page.route(/\/auth\/github\/start/u, (route) => route.fulfill({ body: "GitHub" }));
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(page.getByText("GitHub")).toBeVisible();
  const { origin } = new URL(addressOf(app, "/"));
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(origin);
});

test("whoever calls it off at the provider is on this app's page again, and signs in from there", async ({
  app,
  open,
}) => {
  const page = await open(null, "/nowhere");
  await menu(page, "Sign In");
  await expect(page).toHaveURL(addressOf(app, "/auth/login"));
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
  await expect(page).toHaveURL(addressOf(app, "/auth/login?error=denied"));
  await expect(page.getByText("Authentication was cancelled")).toBeVisible();
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf(app, "/nowhere"));
});

test("a server without any way in says so", async ({ open }) => {
  const page = await open(null, "/auth/login");
  await offer(page);
  await expect(page.getByRole("heading", { name: "No way to sign in yet" })).toBeVisible();
});
