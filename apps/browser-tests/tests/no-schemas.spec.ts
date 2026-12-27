// Checks that no page of either web app loads contract schemas or `zod` in the
// browser. Only `/discord` may bring its own `zod` (inside Discord's SDK).

import type { Locator, Page } from "playwright/test";
import { addressOf, expect, test } from "../fixtures.js";
import { main } from "../steps.js";

test.skip(({ isMobile }) => isMobile, "a page loads the same scripts on every screen");

const ZOD_PATTERN = /\$Zod|ZodError|zod\/v4/u;

function watchScripts(page: Page): { readonly tainted: () => Promise<string[]> } {
  const scripts = new Map<string, Promise<string>>();
  page.on("response", (response) => {
    const url = response.url();
    const type = response.headers()["content-type"] ?? "";
    if (!url.includes(".js") && !type.includes("javascript")) return;
    if (scripts.has(url)) return;
    scripts.set(
      url,
      response.text().catch(() => ""),
    );
  });
  return {
    tainted: async () => {
      const found: string[] = [];
      for (const [url, pending] of scripts) {
        const body = await pending;
        if (ZOD_PATTERN.test(body)) found.push(new URL(url).pathname);
      }
      return found;
    },
  };
}

test("no page loads zod or a contract schema", async ({
  api,
  app,
  context,
  demo,
  // ── quickdraw-experimental:start ──
  rows,
  // ── quickdraw-experimental:end ──
}) => {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });

  const watched = watchScripts(page);
  const publicRoutes: Array<readonly [string, (current: Page) => Locator]> = [
    ["/", (current) => main(current)],
    ["/auth/login", (current) => current.getByRole("button", { name: "Continue as demo user" })],
  ];
  for (const [route, ready] of publicRoutes) {
    await page.goto(addressOf(app, route));
    await expect(ready(page)).toBeVisible();
  }

  const session = await api.sessionFor(demo.adminId);
  await context.addCookies([{ name: "session", value: session, domain: "localhost", path: "/" }]);

  const signedInRoutes: Array<readonly [string, (current: Page) => Locator]> = [
    ["/chats", (current) => main(current).getByRole("heading", { name: "Your Chats" })],
    [
      `/chats/${demo.chatId}`,
      (current) => main(current).getByText("Welcome to the demo chat!", { exact: false }),
    ],
    ...(app.pages === "all"
      ? ([
          ["/profile", (current: Page) => main(current)],
          ["/account", (current: Page) => main(current)],
          ["/admin", (current: Page) => main(current).getByRole("heading", { name: "Admin" })],
          [
            "/admin/userService",
            (current: Page) => current.getByRole("row", { name: "user@demo.local" }),
          ],
        ] as const)
      : []),
    // ── quickdraw-game:start ──
    ...(app.pages === "all" ? ([["/game", (current: Page) => main(current)]] as const) : []),
    ["/scores", (current) => main(current).getByRole("heading", { name: "High Scores" })],
    // ── quickdraw-game:end ──
    // ── quickdraw-experimental:start ──
    ...(app.path === "/experimental"
      ? ([
          ["/board", (current: Page) => current.getByRole("button", { name: "New" })],
          [
            `/board/${await rows.board("Sketch", { user: "Read" })}`,
            (current: Page) => current.getByText("Sketch"),
          ],
        ] as const)
      : []),
    // ── quickdraw-experimental:end ──
  ];

  for (const [route, ready] of signedInRoutes) {
    await page.goto(addressOf(app, route));
    await expect(ready(page)).toBeVisible();
    if (route === "/admin/userService") {
      // Exercises UserServiceAccessEditor in the admin details sidebar
      await page.getByRole("row", { name: "user@demo.local" }).click();
      await expect(page.getByRole("button", { name: "Grant All" })).toBeVisible();
    }
  }

  expect(errors, "page errors while visiting every route").toEqual([]);
  expect(await watched.tainted(), "scripts carrying zod outside /discord").toEqual([]);
});
