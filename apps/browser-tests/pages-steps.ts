/** What the tests of the quickdraw-ui app's pages have in common: how things look, and their code. */

import { webUrl } from "@fitzzero/quickdraw-core/testing/browser";
import type { Locator, Page } from "playwright/test";
import { addressOf, expect } from "./fixtures.js";

/** Pages and their files, but nothing of the API. */
export const isOfWebServer = ({ origin }: URL): boolean => origin === webUrl();

/** A picture of it, once nothing moves in there any more. */
export async function pictureOf(what: Locator): Promise<string> {
  // Until quickdraw-ui draws a page, the browser does, and puts its letters a little differently
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  await expect(what.page().locator(".qd > canvas[hidden]")).toHaveCount(0);
  let picture = "";
  await expect(async () => {
    const before = picture;
    picture = (await what.screenshot()).toString("base64");
    expect(picture === before, "it stands still").toBe(true);
  }).toPass();
  return picture;
}

/** From here on, the page's time only goes on when the test says so. Before that, it needs `page.clock.install()`. */
export async function stopTime(page: Page): Promise<void> {
  // oxlint-disable-next-line project/by-role-and-name -- the page's own clock
  const now = await page.evaluate(() => Date.now());
  // A busy computer takes a while until it gets there, and there's no way back
  await page.clock.pauseAt(now + 10_000);
}
/** Goes on by so many pictures. For the page, so many milliseconds lie between two of them, however long the computer takes. */
export async function goOnBy(page: Page, pictures: number, each = 50): Promise<void> {
  for (let k = 0; k < pictures; k += 1) await page.clock.fastForward(each);
}

/**
 * What the browser tells a screen reader to be the main title. While a page runs, `aria-level` hands that on
 * from one title to the next, and Playwright's own `level` only knows whether something is an `<h1>`.
 */
export async function mainTitles(page: Page): Promise<string[]> {
  const line = await page.context().newCDPSession(page);
  const { nodes } = await line.send("Accessibility.getFullAXTree");
  await line.detach();
  return nodes
    .filter(({ ignored, role }) => !ignored && role?.value === "heading")
    .filter(({ properties = [] }) =>
      properties.some(({ name, value }) => name === "level" && value.value === 1),
    )
    .map(({ name }) => String(name?.value));
}

/** The color of the bar that a phone's browser has, by day and at night. */
export const barsOf = (page: Page): Promise<(string | null)[]> =>
  page
    // oxlint-disable-next-line project/by-role-and-name -- only the browser reads it
    .locator('meta[name="theme-color"]')
    .evaluateAll((all) => all.map((one) => one.getAttribute("content")));

/** Where everything is that somebody can see, press or hear of, by its words. */
export async function places(page: Page): Promise<string[]> {
  const all: string[] = [];
  for (const role of [
    "button",
    "combobox",
    "heading",
    "img",
    "link",
    "list",
    "listitem",
    "paragraph",
    "switch",
    "textbox",
  ] as const) {
    // All at once: one by one, a long page takes a slow computer half a minute
    const those = await page.getByRole(role).evaluateAll((ones) =>
      ones.map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        const at = [x, y, width, height].map((n) => Math.round(n)).join(" ");
        return `${one.textContent}: ${at}`;
      }),
    );
    all.push(...those.map((one) => `${role} ${one}`));
  }
  return all;
}

/**
 * Somebody signs out in another window of the same browser, so this page only says that they have to sign in. `signIn` does
 * that over there again, as somebody with this name, and `comeBack` leads back to this window.
 */
export async function signOutElsewhere(page: Page): Promise<{
  readonly signIn: (name: string) => Promise<void>;
  readonly comeBack: () => Promise<void>;
}> {
  const address = page.url();
  const other = await page.context().newPage();
  await other.goto(addressOf("/account"));
  await other.getByRole("button", { name: "Sign Out All Devices" }).click();
  const question = other.getByRole("dialog");
  await question.getByRole("button", { name: "Sign Out All Devices" }).click();
  await expect(page.getByRole("heading", { name: "Sign In Required" })).toBeVisible();
  await expect(page).toHaveURL(address);
  return {
    signIn: async (name) => {
      // That window has gone there by itself
      await expect(other).toHaveURL(addressOf("/auth/login"));
      await other.getByRole("button", { name: "Continue as demo user" }).click();
      await other.getByRole("link", { name }).click();
      await expect(other).toHaveURL(addressOf("/"));
    },
    comeBack: () =>
      // oxlint-disable-next-line project/by-role-and-name -- for Playwright, each window always has the focus
      page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
      }),
  };
}

/**
 * On the page with every input, the server refuses a name and an address, and the page itself says no to two days that
 * are in the wrong order. Nothing of that is saved, so one can do it again and again.
 */
export async function makeMistakes(page: Page): Promise<void> {
  const type = async (name: string, words: string): Promise<void> => {
    const field = page.getByRole("textbox", { name, exact: true });
    await field.fill(words);
    await field.press("Enter");
  };
  await type("Your name", "Nobody");
  await type("E-mail address, optional", "ada");
  await page.getByRole("textbox", { name: "From" }).fill("2027-03-14");
  await type("Until", "2027-03-12");
  for (const words of [
    "That can't be: somebody is there",
    "That's no e-mail address",
    "That's after it ends",
    "That's before it begins",
  ]) {
    await expect(page.getByText(words)).toBeVisible();
  }
}

/** What the build has written has a mark, until the script takes it over or writes the page itself. */
export const drawnBy = (page: Page, by: "the build" | "the script"): Locator =>
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  page.locator(by === "the build" ? ".qd[data-in]" : ".qd:not([data-in])");
/** The script has the page by now, so the page's code and its look have come, too. */
export const isTaken = (page: Page): Promise<void> =>
  expect(drawnBy(page, "the script")).toHaveCount(1);

/**
 * What draws a page comes behind it. From then on, quickdraw-ui does that and no longer the browser, and nobody sees a
 * difference.
 */
export const isDrawing = (page: Page, isIt = true): Promise<void> =>
  // oxlint-disable-next-line project/by-role-and-name -- nobody can see or hear of it
  expect(page.locator(".qd > canvas")).toBeVisible({ visible: isIt });

/**
 * What draws the pages doesn't reach this one any more, as after a deploy, until somebody calls `letCome`. `lost` is what
 * the page has asked for in vain.
 */
export async function loseWhatDraws(
  page: Page,
): Promise<{ readonly lost: ReadonlySet<string>; readonly letCome: () => void }> {
  const line = { isLost: true, lost: new Set<string>() };
  await page.route(/\/_ui\/chunks\//u, async (route) => {
    const response = await route.fetch();
    const draws = (await response.text()).includes('"webgl2"');
    if (line.isLost && draws) {
      line.lost.add(route.request().url());
      await route.abort();
    } else await route.fulfill({ response });
  });
  return {
    lost: line.lost,
    letCome: () => {
      line.isLost = false;
    },
  };
}

/**
 * All of its HTML is there, and so are the style sheets that it asks for. Before that, a title can stand in the page
 * without its size and its place. Nobody sees that, because a browser shows nothing until then, but a test could measure
 * it.
 */
export const isThrough = (page: Page): Promise<void> =>
  expect
    // oxlint-disable-next-line project/by-role-and-name -- only the browser knows that
    .poll(() => page.evaluate(() => document.readyState))
    .not.toBe("loading");

/**
 * Opens a page whose server says nothing, so it only knows what it brings along. However long this takes on a
 * busy computer, the page doesn't find that slow (`SLOW` in src/pages/frame.ts) before `tookLong`.
 */
export async function openSilent(page: Page, path: string): Promise<void> {
  await page.addInitScript(() => {
    const later = globalThis.setTimeout.bind(globalThis);
    const soon = (what: () => void, wait = 0) => {
      if (wait !== 2500) return later(what, wait);
      addEventListener("tooklong", what);
      return 0;
    };
    Object.assign(globalThis, { setTimeout: soon });
  });
  await page.routeWebSocket(/\/socket\.io\//u, () => undefined);
  await page.route(/\/auth\/providers/u, () => undefined);
  await page.goto(addressOf(path), { waitUntil: "commit" });
  await isThrough(page);
}
/** Now it does. */
export const tookLong = (page: Page): Promise<boolean> =>
  // oxlint-disable-next-line project/by-role-and-name -- only the page's own clock says so
  page.evaluate(() => dispatchEvent(new Event("tooklong")));

/**
 * Leaves the page that is there. Its files and its line to the server can still be on their way, and
 * whatever a test does to those of the next page isn't meant for them.
 */
export async function leave(page: Page): Promise<void> {
  await page.goto("about:blank");
}

// ── quickdraw-game:start ──
/**
 * Holds the code of pages and looks that somebody asks for from now on. What the page that is there
 * needs itself has to come first: held as well, it would never run.
 */
export async function holdCode(page: Page): Promise<{
  /** Something is on its way by now. */
  readonly isAsked: () => Promise<void>;
  /** Whatever is asked for after this comes at once. */
  readonly letPass: () => void;
  /** And so does what was held. */
  readonly letGo: () => void;
}> {
  await isTaken(page);
  const line = { isSlow: true, held: [] as (() => void)[] };
  await page.route(/\/_ui\/chunks\//u, async (route) => {
    const wait = (go: () => void): void => void line.held.push(go);
    if (line.isSlow) await new Promise<void>(wait);
    await route.continue();
  });
  return {
    isAsked: () => expect.poll(() => line.held.length).toBeGreaterThan(0),
    letPass: () => {
      line.isSlow = false;
    },
    letGo: () => {
      line.isSlow = false;
      for (const go of line.held) go();
    },
  };
}
// ── quickdraw-game:end ──

/** Holds what the server answers to these calls, on the next page that this one loads. */
export async function holdAnswers(
  page: Page,
  method: string,
): Promise<{ readonly letGo: () => void }> {
  const line = { isHeld: true, held: [] as (() => void)[], asked: new Set<string>() };
  await page.routeWebSocket(/\/socket\.io\//u, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const text = message.toString();
      const id = /^42(?<id>\d+)\[/u.exec(text)?.groups?.id;
      if (id !== undefined && text.includes(method)) line.asked.add(id);
      server.send(message);
    });
    server.onMessage((message) => {
      const id = /^43(?<id>\d+)\[/u.exec(message.toString())?.groups?.id ?? "";
      const go = (): void => {
        socket.send(message);
      };
      // What it changes comes to a list by itself, and that's held with the answer
      const isMeant =
        line.asked.has(id) || (line.asked.size > 0 && /"qd:c"/u.test(message.toString()));
      if (line.isHeld && isMeant) line.held.push(go);
      else go();
    });
  });
  return {
    letGo: () => {
      line.isHeld = false;
      for (const go of line.held) go();
    },
  };
}
