// What one sees of the quickdraw-ui app's pages before their script has come. The build writes that
// into their HTML, and the script takes it over.

import type { Locator, Page } from "playwright/test";
import { EACH_LOOK, LOOKS } from "../../web-experimental/src/looks/names.js";
// ── quickdraw-game:start ──
import { HEAD_TAPER } from "../../web-experimental/src/snakes/taper.js";
// ── quickdraw-game:end ──
import {
  ELSEWHERE,
  WAYS,
  comesFromAnother,
  gate,
  holdPage,
  holdScripts,
  keeps,
  lookAt,
  seenOn,
  titleShows,
  watchLoads,
} from "../first-steps.js";
import { addressOf, expect, test } from "../fixtures.js";
import { setLetters, sizes } from "../letters.js";
import { GLASS } from "../look-steps.js";
import {
  isDrawing,
  isTaken,
  isThrough,
  leave,
  openSilent,
  places,
  tookLong,
} from "../pages-steps.js";
import { main, openMine, staysPut, topOf } from "../steps.js";

test.skip(({ app }) => app.name !== "quickdraw-ui", "only the quickdraw-ui app does all of this");

// ── quickdraw-game:start ──
/**
 * The snakes come to the home page a few seconds after its first picture, so on a busy computer they would come between two
 * pictures that have to be the same. Here their code never comes; snakes-here.spec.ts has the tests of them.
 */
test.beforeEach(async ({ context }) => {
  // Only their own code has these numbers
  const some = HEAD_TAPER.join(",");
  await context.route(/\/_ui\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(some)) await route.fulfill({ status: 404 });
    else await route.fulfill({ response });
  });
});
test.afterEach(async ({ context }) => {
  // What is still on its way when a test ends is no error
  await context.unrouteAll({ behavior: "ignoreErrors" });
});
// ── quickdraw-game:end ──

/** One that nobody has, but its page is there before it can know that. */
const CHAT = "/chats/cm0000000000000000000000";
/** Each of its own pages, and its title, or the field that one finds there. */
const PAGES = [
  ["/", "Everything wired, nothing hidden"],
  ["/chats", "Your Chats"],
  [CHAT, "Type a message..."],
  ["/auth/login", "Welcome"],
  ["/profile", "Profile"],
  ["/account", "Account Settings"],
  ["/admin", "Admin Dashboard"],
  ["/inputs", "Every input"],
  // ── quickdraw-game:start ──
  ["/scores", "High Scores"],
  // ── quickdraw-game:end ──
] as const;

/** The first picture of a page, the one after its script has come, and what the script writes by itself. */
async function staysTheSame(page: Page, [path, name]: (typeof PAGES)[number], called: string) {
  await watchLoads(page);
  const { letGo } = await holdScripts(page);
  await openSilent(page, path);
  const isAsBefore = await lookAt(page, name, called);
  await letGo();
  await isAsBefore();
  // Nor did anything glide, or go away for a moment
  const hasLogo = path !== "/auth/login";
  expect(await seenOn(page), called).toEqual({ glides: [], hasLogo, hasLost: false });
  // And that's what the script writes where it begins with nothing
  await comesFromAnother(page, addressOf(path));
  await openSilent(page, path);
  await isDrawing(page);
  await isAsBefore();
  await page.close();
}

for (const each of PAGES) {
  test(`${each[0]} is there without its script, and is the same with it, in each look`, async ({
    context,
    isMobile,
    look: own,
  }) => {
    test.slow();
    for (const look of EACH_LOOK.filter((one) => GLASS.has(one) === GLASS.has(own))) {
      const page = await context.newPage();
      // Both have to be right, and neither depends on how wide the window is
      await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
      await keeps(page, { look });
      await staysTheSame(page, each, LOOKS[look].name);
    }
  });
}

for (const [k, [path, name]] of PAGES.entries()) {
  test(`${path} is in letters twice as large before its script, and after it`, async ({
    context,
    look: own,
  }) => {
    // Every look, but not on each page
    const looks = EACH_LOOK.filter((one) => GLASS.has(one) === GLASS.has(own));
    const look = looks[k % looks.length];
    const page = await context.newPage();
    await setLetters(page, 2);
    await keeps(page, { look });
    const { letGo } = await holdScripts(page);
    await openSilent(page, path);
    await titleShows(page, name);
    const before = await sizes(page);
    await letGo();
    expect(await sizes(page)).toEqual(before);
    // Only with the script, a row without room goes on in the next line. Then it's what that writes by itself
    const isAsBefore = await lookAt(page, name);
    await comesFromAnother(page, addressOf(path));
    await openSilent(page, path);
    await isDrawing(page);
    await isAsBefore();
  });
}

test("whoever has chosen no look has the usual one from the first picture on, by day and at night", async ({
  context,
  look: own,
}) => {
  test.skip(GLASS.has(own), "the other project has it");
  test.slow();
  for (const [device, light] of [
    ["light"],
    ["dark"],
    ["light", "night"],
    ["dark", "day"],
  ] as const) {
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: device });
    await keeps(page, { look: undefined, light });
    await staysTheSame(page, PAGES[0], `${light ?? "nothing"} on a ${device} device`);
  }
});

test("a browser that paints before it knows the look lets nothing glide to it", async ({
  context,
}) => {
  const page = await context.newPage();
  await keeps(page, { look: "day" });
  await watchLoads(page);
  // A slow line can end anywhere, also right before the lines that say which look is on
  const paints = "/paints.js";
  await page.route(addressOf(paints), (route) => {
    const body = `for (const one of document.querySelectorAll("#page button")) getComputedStyle(one).color;`;
    return route.fulfill({ contentType: "text/javascript", body });
  });
  await page.route(addressOf("/"), async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    // The page's policy refuses each line in there that isn't its own, but no file of this site
    const file = `<script src="${paints}"></script>`;
    const body = html.replace(/(?=<script>\s*function hereNow)/u, file);
    expect(body).not.toBe(html);
    await route.fulfill({ response, body });
  });
  const { letGo } = await holdScripts(page);
  await openSilent(page, "/");
  await expect(page.getByRole("button", { name: LOOKS.day.name, pressed: true })).toBeVisible();
  await letGo();
  expect(await seenOn(page)).toEqual({ glides: [], hasLogo: true, hasLost: false });
});

for (const path of ["/chats", CHAT, "/profile", "/admin", "/inputs"]) {
  test(`${path} says that the server takes long, and nothing moves for that`, async ({
    context,
  }) => {
    const page = await context.newPage();
    await openSilent(page, path);
    await isTaken(page);
    const words = main(page).getByText(/^Warming up the server/u);
    await expect(words).toBeHidden();
    const before = await places(page);
    await tookLong(page);
    await expect(words).toBeInViewport({ ratio: 1 });
    // All that was there is where it was. On a desk, the sidebar says it as well
    expect(await places(page)).toEqual(expect.arrayContaining(before));
  });
}

for (const [what, ink, light] of [
  ["another ink", "blue", undefined],
  ["the night", undefined, "night"],
  ["another ink and the day", "green", "day"],
] as const) {
  test(`somebody who has chosen ${what} never sees anything else`, async ({ context }) => {
    const page = await context.newPage();
    // The device has the other light
    await page.emulateMedia({ colorScheme: light === "day" ? "dark" : "light" });
    await keeps(page, { ink, light });
    const { letGo } = await holdScripts(page);
    await openSilent(page, "/chats");
    const isAsBefore = await lookAt(page, "Your Chats");
    await letGo();
    await isAsBefore();
    // And that's what the script writes where it begins with nothing
    await comesFromAnother(page, addressOf("/chats"));
    await openSilent(page, "/chats");
    await isDrawing(page);
    await isAsBefore();
  });
}

test("during a deploy, a script from another build writes the page itself", async ({ context }) => {
  const page = await context.newPage();
  await openSilent(page, "/chats");
  await isDrawing(page);
  const isAsBefore = await lookAt(page, "Your Chats");
  // It had other words then, and other sizes
  await comesFromAnother(page, addressOf("/chats"), (html) =>
    html.replaceAll("New Chat", "New").replaceAll("44px", "60px"),
  );
  const { letGo } = await holdScripts(page);
  await openSilent(page, "/chats");
  await expect(main(page).getByRole("button", { name: "New", exact: true })).toBeVisible();
  await letGo();
  await isAsBefore();
});

test.describe("in a window that gets another width", () => {
  const [desk, small, phone] = [
    { width: 1280, height: 800 },
    { width: 800, height: 800 },
    { width: 390, height: 844 },
  ];
  /** How high everything is that one can press. */
  async function heights(page: Page): Promise<(number | undefined)[]> {
    const all = page.getByRole("button").or(page.getByRole("link"));
    return Promise.all((await all.all()).map(async (one) => (await one.boundingBox())?.height));
  }

  test("it's the page for that one, once the script is there", async ({ context, isMobile }) => {
    const [here, there] = isMobile ? [phone, desk] : [desk, small];
    const page = await context.newPage();
    await page.setViewportSize(there);
    await openSilent(page, "/chats");
    await isTaken(page);
    const isAsBefore = await lookAt(page, "Your Chats");
    await page.setViewportSize(here);
    await openSilent(page, "/chats");
    await isDrawing(page);
    await page.setViewportSize(there);
    await isAsBefore();
  });

  test("it keeps its look until then", async ({ context, isMobile }) => {
    const [here, there] = isMobile ? [phone, desk] : [desk, small];
    const page = await context.newPage();
    const { letGo } = await holdScripts(page);
    await page.setViewportSize(here);
    await openSilent(page, "/chats");
    await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
    const before = await heights(page);
    await page.setViewportSize(there);
    expect(await heights(page)).toEqual(before);
    await letGo();
    const isAsNow = await lookAt(page, "Your Chats");
    await openSilent(page, "/chats");
    await isDrawing(page);
    await isAsNow();
  });
});

test.describe("the menu on a desk, for somebody who is signed in", () => {
  test.skip(({ isMobile }) => isMobile, "on a phone, it's closed");
  /** The page of all chats has the same names, and that comes behind the menu. */
  const inMenu = (page: Page, name: string): Locator =>
    page.getByRole("group", { name: "Menu" }).getByRole("link", { name, exact: true });

  test("nobody reads that they have to sign in before it's known", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const { letGo } = await holdScripts(page);
    await page.goto(addressOf("/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Home")).toBeVisible();
    const [me, signIn] = [
      page.getByRole("button", { name: "Demo User" }),
      page.getByRole("link", { name: "Sign In" }),
    ];
    expect(await signIn.isVisible()).toBe(false);
    await letGo();
    while (!(await me.isVisible())) expect(await signIn.isVisible()).toBe(false);
  });

  test("it stands still from the first picture on, once they have been here", async ({ open }) => {
    const page = await open("user", "/nowhere");
    const [chat, below] = [inMenu(page, "Welcome 👋"), inMenu(page, "Lab")];
    await expect(chat).toBeVisible();
    const at = await topOf(below);
    const { letGo } = await holdScripts(page);
    await page.goto(addressOf("/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Chats")).toBeVisible();
    await expect(chat).toBeHidden();
    expect(await topOf(below)).toBe(at);
    await staysPut(below, async () => {
      await letGo();
      await expect(chat).toBeVisible();
    });
  });

  test("whoever has signed out leaves nothing of that behind", async ({ open }) => {
    const page = await open("user", "/nowhere");
    await expect(inMenu(page, "Welcome 👋")).toBeVisible();
    await openMine(page, "Demo User");
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();
    await holdScripts(page);
    await page.goto(addressOf("/chats"), { waitUntil: "commit" });
    await expect(inMenu(page, "Home")).toBeVisible();
    await expect(inMenu(page, "Chats")).toBeHidden();
  });
});

test("the bar of a chat stands still when its name comes", async ({ open, seeded }) => {
  const page = await open("user", "/nowhere");
  const { letGo } = await holdScripts(page);
  await page.goto(addressOf(`/chats/${seeded.chatId}`), { waitUntil: "commit" });
  const standard = page.getByRole("button", { name: "Standard app" });
  await expect(standard).toBeVisible();
  await isThrough(page);
  const before = await standard.boundingBox();
  await letGo();
  await expect(page.getByRole("banner").getByRole("heading", { name: "Welcome 👋" })).toBeVisible();
  expect(await standard.boundingBox()).toEqual(before);
});

test("a browser that keeps nothing promises no chats", async ({ context }) => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    const localStorage = {
      get: (): never => {
        throw new DOMException("The user denied permission to access it.", "SecurityError");
      },
    };
    Object.defineProperties(globalThis, { localStorage });
  });
  await holdScripts(page);
  await openSilent(page, "/chats");
  await expect(page.getByRole("heading", { name: "Your Chats" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chats", exact: true })).toBeHidden();
});

/** Opens a page. Its own code, which has these words in it, only comes once the server has said this. */
async function openLate(page: Page, address: string, words: string, said: string): Promise<void> {
  await leave(page);
  const { held, letGo } = gate();
  await page.route(/\/chunks\//u, async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes(words)) await held;
    await route.fulfill({ response });
  });
  const socket = page.waitForEvent("websocket");
  await page.goto(address, { waitUntil: "commit" });
  const server = await socket;
  await server.waitForEvent("framereceived", ({ payload }) => payload.toString().includes(said));
  letGo();
}
test("what the server says before the page's own code is there stands on it then", async ({
  open,
}) => {
  const mine = await open("user", "/nowhere");
  await openLate(mine, addressOf("/"), "Zero to realtime", "Demo User");
  await openMine(mine, "Demo User");
  const nobodys = await open(null, "/chats");
  const isAsBefore = await lookAt(nobodys, "Sign In Required");
  await openLate(nobodys, addressOf("/chats"), "Create New Chat", '"userId":null');
  await isAsBefore();
});

test("whoever has scrolled before the script has come stays there", async ({ context }) => {
  const page = await context.newPage();
  const { letGo } = await holdScripts(page);
  await openSilent(page, "/");
  const title = "Zero to realtime in four commands";
  await page.getByRole("heading", { name: title }).scrollIntoViewIfNeeded();
  const isAsBefore = await lookAt(page, title);
  await letGo();
  await isAsBefore();
});

test.describe("whoever comes back to where they have read on", () => {
  /** Somebody reads on, goes elsewhere and comes back. The title that they were at, and where it was. */
  async function comeBack(page: Page) {
    const title = page.getByRole("heading", { name: "Zero to realtime in four commands" });
    await title.scrollIntoViewIfNeeded();
    const at = await topOf(title);
    await page.goto(addressOf(ELSEWHERE));
    const { letGo } = await holdScripts(page);
    await page.goBack({ waitUntil: "commit" });
    await expect(title).toBeVisible();
    return { title, at, letGo };
  }

  test("is there from the first picture on", async ({ open }) => {
    const { title, at, letGo } = await comeBack(await open("user", "/"));
    expect(Math.abs((await topOf(title)) - at)).toBeLessThan(1);
    await staysPut(title, letGo);
  });

  test("is there too when a script from another build writes the page", async ({ open }) => {
    const page = await open("user", "/");
    await comesFromAnother(page, addressOf("/"));
    const { title, at, letGo } = await comeBack(page);
    await letGo();
    expect(Math.abs((await topOf(title)) - at)).toBeLessThan(1);
  });

  test("stays at the beginning once they have gone up there", async ({ open, viewport }) => {
    const page = await open("user", "/");
    const first = page.getByRole("heading", { level: 1 });
    const atFirst = await topOf(first);
    const { letGo } = await comeBack(page);
    await page.mouse.move((viewport?.width ?? 0) * 0.7, 400);
    await page.mouse.wheel(0, -5000);
    await expect.poll(() => topOf(first)).toBe(atFirst);
    await staysPut(first, letGo);
  });
});

test("nothing moves when the script comes, and then the page works", async ({ context }) => {
  const page = await context.newPage();
  const { letGo } = await holdScripts(page);
  await openSilent(page, "/chats");
  const title = page.getByRole("heading", { name: "Your Chats" });
  await expect(title).toBeVisible();
  await staysPut(title, letGo);
  await main(page).getByRole("button", { name: "New Chat" }).click();
  await expect(page.getByRole("dialog", { name: "Create New Chat" })).toBeVisible();
});

test("whoever changes over to the standard app before the script has come gets it then", async ({
  context,
}) => {
  const page = await context.newPage();
  const { held, letGo } = gate();
  await page.route(/\/_ui\/.+\.js/u, async (route) => {
    await held;
    await route.continue();
  });
  await openSilent(page, "/chats");
  await page.getByRole("button", { name: "Standard app" }).click();
  letGo();
  await expect(page.getByRole("button", { name: "quickdraw-ui app" })).toBeVisible();
  await expect(page).toHaveURL(addressOf("/chats"));
});

for (const [way, comeTo] of Object.entries(WAYS)) {
  test.describe(`whoever is quicker than the script, ${way}`, () => {
    test("stays where they have scrolled", async ({ open }) => {
      const page = await open("user", "/nowhere");
      // What somebody adds to a link changes nothing
      const { letGo } = await comeTo(page, `${addressOf("/")}?from=elsewhere`);
      const title = page.getByRole("heading", { name: "Zero to realtime in four commands" });
      await title.scrollIntoViewIfNeeded();
      await staysPut(title, letGo);
    });

    test("loses no word that they have typed", async ({ open, seeded }) => {
      const page = await open("user", "/nowhere");
      const { letGo } = await comeTo(page, addressOf(`/chats/${seeded.chatId}`));
      const field = page.getByRole("textbox", { name: "Message" });
      await field.pressSequentially("I was quicker");
      await letGo();
      await expect(field).toHaveValue("I was quicker");
      await expect(field).toBeFocused();
      await page.getByRole("button", { name: "Send message" }).click();
      await expect(page.getByText("I was quicker")).toBeVisible();
      await expect(field).toHaveValue("");
    });

    test("has sent what they have written with Enter, and only once", async ({ open, seeded }) => {
      const page = await open("user", "/nowhere");
      const { letGo } = await comeTo(page, addressOf(`/chats/${seeded.chatId}`));
      const field = page.getByRole("textbox", { name: "Message" });
      await field.pressSequentially("I was quicker");
      await field.press("Enter");
      await field.press("Enter");
      // No new line has begun
      await expect(field).toHaveValue("I was quicker");
      await letGo();
      await expect(page.getByText("I was quicker")).toBeVisible();
      await expect(page.getByText("Sending…")).toBeHidden();
      await expect(page.getByText("I was quicker")).toHaveCount(1);
      await expect(field).toHaveValue("");
    });

    test("gets what they have pressed", async ({ open }) => {
      const page = await open("user", "/nowhere");
      const { letGo } = await comeTo(page, addressOf("/chats"));
      await page.getByRole("button", { name: "Chats", exact: true }).click();
      await page.getByRole("button", { name: "New Chat" }).click();
      const dialog = page.getByRole("dialog", { name: "Create New Chat" });
      await expect(dialog).toBeHidden();
      await letGo();
      await expect(dialog).toBeVisible();
      await page.keyboard.type("Weekend");
      await page.keyboard.press("Enter");
      await expect(page.getByText("No messages yet. Start the conversation!")).toBeVisible();
    });
  });
}

test("whoever has to sign in gets what they have pressed before they knew that", async ({
  open,
}) => {
  const page = await open(null, "/nowhere");
  // So the server has said that nobody is signed in before the page begins
  const { isKnown, letGo } = await holdPage(page, "Create New Chat");
  await page.goto(addressOf("/chats"), { waitUntil: "commit" });
  // On a phone, the looks are in the menu
  const look = page.getByRole("button", { name: /^Look: / });
  await look.or(page.getByRole("button", { name: "Open menu" })).click();
  await isKnown;
  letGo();
  await expect(page.getByRole("button", { name: LOOKS.office.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeAttached();
});

/** Somebody writes a message in letters so many times as large as usual, and the script takes long. */
async function writeEarly(page: Page, by: number, chatId: string) {
  await setLetters(page, by);
  const { letGo } = await WAYS["for the first time"](page, addressOf(`/chats/${chatId}`));
  const field = page.getByRole("textbox", { name: "Message" });
  await field.pressSequentially("I was quicker");
  return { field, letGo };
}
for (const [size, by] of [
  ["of the usual size", 1],
  ["twice as large", 2],
] as const) {
  test(`whoever types and then presses something keeps both, in letters ${size}`, async ({
    open,
    seeded,
  }) => {
    const page = await open("user", "/nowhere");
    const { field, letGo } = await writeEarly(page, by, seeded.chatId);
    // On a phone, the looks are in the menu
    const look = page.getByRole("button", { name: /^Look: / });
    await look.or(page.getByRole("button", { name: "Open menu" })).click();
    await letGo();
    await expect(page.getByRole("button", { name: LOOKS.office.name })).toBeVisible();
    await expect(field).toHaveValue("I was quicker");
  });
}
test("Enter counts once in letters twice as large, too", async ({ open, seeded }) => {
  const page = await open("user", "/nowhere");
  const { field, letGo } = await writeEarly(page, 2, seeded.chatId);
  await field.press("Enter");
  await letGo();
  await expect(page.getByText("I was quicker")).toBeVisible();
  await expect(page.getByText("Sending…")).toBeHidden();
  await expect(page.getByText("I was quicker")).toHaveCount(1);
  await expect(field).toHaveValue("");
});
