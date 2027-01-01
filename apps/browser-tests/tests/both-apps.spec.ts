// Two web apps are at the same addresses. Everybody gets the one that quickdraw-ui draws, until they
// change over to the standard one with one press, and back with one more. Which pages are whose is in
// apps/web-experimental/src/ours.ts.

import { webUrl } from "@fitzzero/quickdraw-core/testing/browser";
import type { Locator, Page } from "playwright/test";
import { STANDARD } from "../apps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { again, main, menu, userMenu } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "each begins where nobody has chosen anything");

/** In its bar, each app offers the other one. So this also says which one is there. */
const toStandard = (page: Page): Locator => page.getByRole("button", { name: "Standard app" });
const toOurs = (page: Page): Locator => page.getByRole("button", { name: "quickdraw-ui app" });
/** Changes over from the standard app. Its button is there before the script that answers it. */
async function changeToOurs(page: Page): Promise<void> {
  await again(async (patience) => {
    if (await toOurs(page).isVisible()) await toOurs(page).click({ timeout: patience });
    await expect(toStandard(page)).toBeVisible({ timeout: 4 * patience });
  });
}
/** The standard app knows who is here, so its script runs. On a phone, that stands in the menu. */
async function runsFor(page: Page, name: string): Promise<void> {
  const me = page.getByRole("button", { name });
  const opens = page.getByRole("button", { name: "Open menu" });
  const isPhone = await opens.isVisible();
  await again(async (patience) => {
    if (await me.isVisible()) return;
    if (await opens.isVisible()) await opens.click({ timeout: patience });
    await expect(me).toBeVisible({ timeout: 2 * patience });
  });
  if (!isPhone) return;
  await page.keyboard.press("Escape");
  await expect(me).toBeHidden();
}
/** Each page that this one loads from now on. */
function loadsOf(page: Page): readonly string[] {
  const loads: string[] = [];
  page.on("domcontentloaded", () => {
    loads.push(new URL(page.url()).pathname);
  });
  return loads;
}

test("somebody new gets our app, and the standard one where only that has a page", async ({
  open,
}) => {
  const page = await open(null, "/");
  await expect(toStandard(page)).toBeVisible();
  for (const path of ["/chats", "/profile", "/nowhere", "/nowhere/at-all"]) {
    await page.goto(addressOf(path));
    await expect(toStandard(page), path).toBeVisible();
  }
  // ── quickdraw-game:start ──
  await page.goto(addressOf("/game"));
  await expect(toOurs(page)).toBeVisible();
  // ── quickdraw-game:end ──
  const admin = await open("admin", "/admin/userService");
  await expect(toOurs(admin)).toBeVisible();
});

test("one press changes the app at the same address, and one more changes it back", async ({
  open,
  seeded,
}) => {
  const page = await open("user", "/nowhere");
  for (const path of ["/", "/chats?from=mail", `/chats/${seeded.chatId}`, "/account"]) {
    await page.goto(addressOf(path));
    await toStandard(page).click();
    await expect(toOurs(page), path).toBeVisible();
    await expect(page).toHaveURL(addressOf(path));
    await page.reload();
    await expect(toOurs(page), path).toBeVisible();
    await expect(toStandard(page)).toBeHidden();
    await changeToOurs(page);
    await expect(page).toHaveURL(addressOf(path));
    await page.reload();
    await expect(toStandard(page), path).toBeVisible();
  }
});

test("the browser remembers the standard app, also when it was closed", async ({ open }) => {
  const page = await open(null, "/nowhere/at-all");
  await toStandard(page).click();
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  await expect(toOurs(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/nowhere/at-all"));
  const another = await page.context().newPage();
  await another.goto(addressOf("/"));
  await expect(toOurs(another)).toBeVisible();
  const cookies = await page.context().cookies();
  const inAMonth = Date.now() / 1000 + 30 * 24 * 60 * 60;
  const lasting = cookies.filter(({ expires }) => expires > inAMonth);
  expect(lasting.map(({ name, value }) => ({ name, value }))).toEqual([STANDARD.cookie]);
});

test("from a page that only one app has, the other one begins at its home page", async ({
  open,
}) => {
  const page = await open("admin", "/admin/userService");
  await changeToOurs(page);
  await expect(page).toHaveURL(addressOf("/"));
  await menu(page, "Boards");
  await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
  await toStandard(page).click();
  await expect(toOurs(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/"));
  // This one stands in the frame with all others
  await changeToOurs(page);
  await menu(page, "Chats");
  // On a phone, the menu of the page before is still open until then
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await menu(page, "Inputs");
  await expect(page).toHaveURL(addressOf("/inputs"));
  await expect(page.getByRole("heading", { name: "Every input" })).toBeVisible();
  await toStandard(page).click();
  await expect(toOurs(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/"));
});

test("whoever has chosen the standard app goes through its pages without loading any", async ({
  open,
}) => {
  const page = await open("user", "/chats");
  await toStandard(page).click();
  await expect(toOurs(page)).toBeVisible();
  await runsFor(page, "Demo User");
  const loads = loadsOf(page);
  await userMenu(page, "Demo User", "Account");
  await expect(main(page).getByRole("heading", { name: "Account Settings" })).toBeVisible();
  await menu(page, "Home");
  await expect(page).toHaveURL(addressOf("/"));
  await expect(toOurs(page)).toBeVisible();
  expect(loads).toEqual([]);
  // And a board is there for them, too, although only our app has any
  await page.goto(addressOf("/board"));
  await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
  await page.getByRole("link", { name: "Home" }).click();
  await expect(toOurs(page)).toBeVisible();
});

test("our app loads a page that only the standard one has, and its links lead back into ours", async ({
  open,
}) => {
  const page = await open("admin", "/account");
  const loads = loadsOf(page);
  await userMenu(page, "Demo Admin", "Admin");
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
  await main(page)
    .getByRole("link", { name: /^Users/u })
    .click();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  // Next's own router asks for the page of a link by script, and this one isn't its own
  await menu(page, "Back to App");
  await expect(toStandard(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/"));
  expect(loads).toEqual(["/admin/userService", "/"]);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  await page.goBack();
  await expect(toStandard(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
  await page.goBack();
  await expect(toStandard(page)).toBeVisible();
  await expect(page).toHaveURL(addressOf("/account"));
});

test.describe("Back shows a page of the app that is chosen by now", () => {
  // The browser keeps what it has loaded, and on Back it takes that without asking, unless it has to ask
  test("where the browser has kept what the other one had there", async ({ open }) => {
    const page = await open("user", "/chats");
    await expect(toStandard(page)).toBeVisible();
    await menu(page, "Boards");
    await toStandard(page).click();
    await expect(toOurs(page)).toBeVisible();
    await expect(page).toHaveURL(addressOf("/"));
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
    await page.goBack();
    // Only our app has been there before
    await expect(page).toHaveURL(addressOf("/chats"));
    await expect(toOurs(page)).toBeVisible();
    await changeToOurs(page);
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Boards" })).toBeVisible();
    await page.goForward();
    // And here only the standard one
    await expect(page).toHaveURL(addressOf("/"));
    await expect(toStandard(page)).toBeVisible();
  });

  test("where the browser has kept a whole page, just as it was", async ({ open }) => {
    const page = await open("user", "/chats");
    await expect(main(page).getByRole("heading", { name: "Your Chats" })).toBeVisible();
    const elsewhere = await page.context().newPage();
    await elsewhere.goto(addressOf("/"));
    await toStandard(elsewhere).click();
    await expect(toOurs(elsewhere)).toBeVisible();
    // Playwright switches that off in its browsers, so the page only hears that it has come back
    // oxlint-disable-next-line project/by-role-and-name -- nobody can do it by hand here
    await page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await expect(toOurs(page)).toBeVisible();
    await expect(page).toHaveURL(addressOf("/chats"));
  });

  test("where our app went on without loading", async ({ open }) => {
    const page = await open("user", "/");
    await menu(page, "Chats");
    await expect(main(page).getByRole("heading", { name: "Your Chats" })).toBeVisible();
    await toStandard(page).click();
    await expect(toOurs(page)).toBeVisible();
    await runsFor(page, "Demo User");
    await page.goBack();
    await expect(page).toHaveURL(addressOf("/"));
    await expect(toOurs(page)).toBeVisible();
  });

  test("where the standard app did, also to a page that only that one has", async ({ open }) => {
    const page = await open("admin", "/chats");
    await toStandard(page).click();
    await expect(toOurs(page)).toBeVisible();
    await userMenu(page, "Demo Admin", "Admin");
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    await menu(page, "Back to App");
    await expect(page).toHaveURL(addressOf("/"));
    await changeToOurs(page);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    await page.goBack();
    await expect(toStandard(page)).toBeVisible();
    await expect(main(page).getByRole("heading", { name: "Your Chats" })).toBeVisible();
  });
});

test.describe("an old address, from when our app was below /experimental", () => {
  test("leads to the same page, with its question", async ({ open }) => {
    const page = await open("user", "/experimental");
    await expect(page).toHaveURL(addressOf("/"));
    await expect(toStandard(page)).toBeVisible();
    for (const path of ["/chats?from=mail", "/nowhere/at-all"]) {
      await page.goto(addressOf(`/experimental${path}`));
      await expect(page).toHaveURL(addressOf(path));
      await expect(toStandard(page)).toBeVisible();
    }
    // Pages of quickdraw-ui itself were below the lab at first
    for (const path of ["/lab", "/lab/garden", "/lab/index.html"]) {
      await page.goto(addressOf(`/experimental${path}`));
      await expect(page.getByRole("heading", { name: "Sidebar", level: 1 })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/lab");
    }
  });

  test("opens the board that somebody has sent around, also in the standard app", async ({
    open,
    rows,
  }) => {
    const board = await rows.board("Shop", { user: "Read" });
    const page = await open("user", `/experimental/board/${board}`);
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
    await expect(page).toHaveURL(addressOf(`/board/${board}`));
    await page.goto(addressOf("/"));
    await toStandard(page).click();
    await expect(toOurs(page)).toBeVisible();
    await page.goto(addressOf(`/experimental/board/${board}`));
    await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
  });
});

for (const [name, change, stays, path] of [
  ["our app", undefined, toStandard, "/profile"],
  // It always begins at its home page then
  ["the standard app", toStandard, toOurs, "/"],
] as const) {
  test(`whoever signs in, or can't, is in ${name} again`, async ({ open }) => {
    const page = await open(null, "/profile");
    await change?.(page).click();
    await expect(stays(page)).toBeVisible();
    const signIn = main(page).getByRole("link", { name: "Sign In" });
    const demo = page.getByRole("button", { name: "Continue as demo user" });
    await signIn.click();
    await demo.click();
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
    await demo.click();
    await page.getByRole("link", { name: "Demo User" }).click();
    await expect(page).toHaveURL(addressOf(path));
    await expect(stays(page)).toBeVisible();
    await userMenu(page, "Demo User", "Profile");
    await expect(main(page).getByRole("heading", { name: "Demo User" })).toBeVisible();
  });
}

// ── quickdraw-game:start ──
test("from the game one signs in on our page, and is in the game again", async ({ open }) => {
  const page = await open(null, "/game");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(addressOf("/auth/login"));
  await expect(page).toHaveTitle("Sign In");
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.getByRole("link", { name: "Demo User" }).click();
  await expect(page).toHaveURL(addressOf("/game"));
  await expect(page.getByRole("button", { name: "Host a party" })).toBeVisible();
  await expect(toOurs(page)).toBeVisible();
});
// ── quickdraw-game:end ──

test("a link to the home page looks the same elsewhere, whichever app answers", async () => {
  /** What stands in the head of the home page for search engines, for chats and for home screens. */
  async function headFor(cookie: string): Promise<ReadonlyMap<string, string>> {
    const html = await (await fetch(webUrl(), { headers: { cookie } })).text();
    const tags = html.matchAll(
      /<(?:meta|link) (?:name|property|rel)="(?<name>[^"]+)" (?:content|href)="(?<says>[^"]*)"/gu,
    );
    const title = /<title>(?<says>[^<]*)/u.exec(html)?.groups?.says ?? "";
    const head = new Map([["title", title]]);
    for (const { groups: { name = "", says = "" } = {} } of tags) {
      head.set(name, name === "og:image" ? new URL(says).pathname : says);
    }
    return head;
  }
  const { name, value } = STANDARD.cookie ?? { name: "", value: "" };
  const [ours, standard] = [await headFor(""), await headFor(`${name}=${value}`)];
  for (const what of [
    ...["title", "description", "manifest", "apple-touch-icon", "twitter:card"],
    ...["og:title", "og:description", "og:site_name", "og:type", "og:image", "og:image:alt"],
    ...["og:image:width", "og:image:height"],
  ]) {
    expect(standard.get(what), what).toBeTruthy();
    expect(ours.get(what), what).toBe(standard.get(what));
  }
  expect(ours.get("canonical")).toBe("/");
  const picture = await fetch(webUrl() + (ours.get("og:image") ?? ""));
  expect(picture.headers.get("content-type")).toBe("image/png");
  // A PNG says its size at its beginning
  const file = new DataView(await picture.arrayBuffer());
  expect(String(file.getUint32(16))).toBe(ours.get("og:image:width"));
  expect(String(file.getUint32(20))).toBe(ours.get("og:image:height"));
});

test("a search finds what is there for everybody, and passes by the rest", async () => {
  // What the server sends, before any script
  const robotsAt = async (path: string): Promise<string | undefined> => {
    const html = await (await fetch(addressOf(path))).text();
    return /<meta name="robots" content="(?<says>[^"]*)"/u.exec(html)?.groups?.says;
  };
  expect(await robotsAt("/account")).toBe("noindex");
  expect(await robotsAt("/nowhere")).toBe("noindex");
  expect(await robotsAt("/")).toBeUndefined();
});
