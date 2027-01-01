/**
 * What every browser test starts with: a server and a database of its
 * worker's own, the demo's three people in fresh rows, and pages that fail
 * the test when they log an error, or when the browser refuses them something.
 */

import { test as base, expect, type BrowserContext, type Page } from "playwright/test";
import type { AccessLevel } from "@project/shared";
import type { BrowserServer } from "../api/src/__tests__/utils/browser-server.js";
import { API_URL, STANDARD, webUrl, type App, type AppPage } from "./apps.js";
// ── quickdraw-experimental:start ──
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import type { LookName } from "../web-experimental/src/looks/names.js";

/**
 * Only for a commit of quickdraw-ui, which somebody tries before its release (`ui:update`): that's TypeScript, and Node
 * reads it anywhere but inside `node_modules`. The one from npm is JavaScript.
 */
function readCommitOfUi(): void {
  registerHooks({
    load: (url, context, next) => {
      if (!/\/@fitzzero\/quickdraw-ui\/.+\.ts$/u.test(url)) return next(url, context);
      const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"));
      return { format: "module", source, shortCircuit: true };
    },
  });
}

/**
 * Playwright asks a page everything as if somebody had just pressed something there, and
 * quickdraw-ui leaves whoever has done that where they are. So only what a test presses counts.
 */
function countOnlyHands(): void {
  const now = { hasBeenActive: false, isActive: false };
  const press = ({ isTrusted }: Event): void => {
    now.hasBeenActive ||= isTrusted;
  };
  for (const name of ["pointerdown", "keydown"]) addEventListener(name, press, true);
  Object.defineProperty(navigator, "userActivation", { value: now });
}
// ── quickdraw-experimental:end ──

/**
 * A page tells its test what the browser has refused it, because the page's own policy doesn't allow that. What a policy
 * only reports stops nothing, so it doesn't count.
 */
async function hearRefusals(
  window: BrowserContext,
  hears: (refusal: string) => void,
): Promise<void> {
  const [tell, known] = ["tellRefusal", new Set<string>()];
  await window.exposeBinding(tell, (_, refusal: string) => {
    if (!known.has(refusal)) hears(refusal);
    known.add(refusal);
  });
  await window.addInitScript((name) => {
    addEventListener("securitypolicyviolation", (event) => {
      const { disposition, effectiveDirective, blockedURI, sourceFile, lineNumber } = event;
      if (disposition === "report") return;
      const where = `${location.pathname}, ${sourceFile}:${String(lineNumber)}`;
      const refusal = `Refused by its ${effectiveDirective}: ${blockedURI} (${where})`;
      const tells: unknown = Reflect.get(globalThis, name);
      if (typeof tells === "function") Reflect.apply(tells, undefined, [refusal]);
    });
  }, tell);
}
/** What the browser logs about that itself. It has the whole policy in it, and of a text as code it says nothing. */
const POLICY_LOG = /violates the (?:following|document's) Content Security Policy/;

/** The demo's people. Their rights: packages/db/src/demo.ts. */
const PEOPLE = ["admin", "moderator", "user"] as const;
export type Person = (typeof PEOPLE)[number];
type Seeded = Awaited<ReturnType<BrowserServer["reset"]>>;

export interface ProjectOptions {
  // ── quickdraw-experimental:start ──
  /** The look that somebody has chosen for the quickdraw-ui app's pages before. "usual": they have chosen none. */
  look: LookName | "usual";
  // ── quickdraw-experimental:end ──
  /** The app under test (playwright.config.ts). */
  app: App;
}

/** Rows a test needs before its page opens. Nobody hears of them: what has to arrive live goes through `server.as()`. */
interface Rows {
  /** A new user, by name; the id. */
  user(name: string, serviceAccess?: Readonly<Record<string, AccessLevel>>): Promise<string>;
  /** A chat of these people, each at a level; the id. */
  chat(title: string, members: Partial<Record<Person, AccessLevel>>): Promise<string>;
  /** Messages, oldest first, one a minute until now. The demo's chat has four from this moment: a long talk takes a chat of its own. */
  messages(chatId: string, from: Person, texts: readonly string[]): Promise<void>;
  /** Documents of the admin's. The demo has one, "Getting started". */
  documents(titles: readonly string[]): Promise<void>;
  // ── quickdraw-experimental:start ──
  /** One of the demo's people is called something else, and has a picture at this address. */
  rename(person: Person, name: string, image: string): Promise<void>;
  /** An empty board of the admin's, shared with these people; the id. The demo has none. */
  board(title: string, others: Partial<Record<Person, AccessLevel>>): Promise<string>;
  // ── quickdraw-experimental:end ──
  // ── quickdraw-game:start ──
  /** Somebody who has only come to play, by name; the id. */
  guest(name: string): Promise<string>;
  /** Best runs in the server's world, and of so many runners besides. The first of those has run the farthest. */
  scores(runs: Partial<Record<Person, number>>, runners?: number): Promise<void>;
  // ── quickdraw-game:end ──
}

interface EachTest {
  seeded: Seeded;
  rows: Rows;
  /**
   * Opens a page of the app in a browser window of its own, for one of the demo's people, any user's id, or a visitor
   * (`null`). A page that logs an error fails its test, and so does one that the browser refuses something, unless
   * that's what has to happen: `hasToLog` are the words for it.
   */
  open: (
    who: Person | { readonly id: string } | null,
    path: string,
    hasToLog?: string,
  ) => Promise<Page>;
}
interface EachWorker {
  server: BrowserServer;
}

/**
 * What the browser logs about the network by itself, no error of the page's:
 * a request that failed, and a send in the moment after the server closed the
 * socket.
 */
const NETWORK_LOG =
  /^(Failed to load resource|WebSocket connection to |WebSocket is already in CLOSING or CLOSED state)/;

export const test = base.extend<ProjectOptions & EachTest, EachWorker>({
  app: [STANDARD, { option: true }],
  // ── quickdraw-experimental:start ──
  look: ["bones", { option: true }],
  // Playwright's own: what the browser has kept of an earlier visit
  storageState: async ({ app: { cookie }, look }, use) => {
    const localStorage = look === "usual" ? [] : [{ name: "quickdraw-look", value: look }];
    const forEver = { expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const };
    const cookies = cookie ? [{ ...cookie, domain: "localhost", path: "/", ...forEver }] : [];
    await use({ cookies, origins: [{ origin: webUrl(), localStorage }] });
  },
  context: async ({ context }, use) => {
    await context.addInitScript(countOnlyHands);
    const refusals: string[] = [];
    await hearRefusals(context, (refusal) => refusals.push(refusal));
    await use(context);
    expect(refusals, "what the browser refused the pages").toEqual([]);
  },
  // ── quickdraw-experimental:end ──

  server: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's needs from this pattern
    async ({}, use) => {
      // before the API's modules load: the logger reads the environment then
      Object.assign(process.env, {
        NODE_ENV: "test",
        LOG_LEVEL: "error",
        ENABLE_MOCK_OAUTH: "true",
        ENABLE_DEV_CREDENTIALS: "true",
        SERVICE_DEFAULT_ACCESS: "userService:Read",
        JWT_SECRET: "test-jwt-secret-of-at-least-32-characters",
      });
      // ── quickdraw-experimental:start ──
      readCommitOfUi();
      // ── quickdraw-experimental:end ──
      const { BrowserServer } = await import("../api/src/__tests__/utils/browser-server.js");
      const server = await BrowserServer.open({ webUrl: webUrl(), apiUrl: API_URL });
      await use(server);
      await server.close();
    },
    // Its own time, or the first test would have less of it: a busy computer takes half a
    // minute to load the server and make the database
    { scope: "worker", timeout: 180_000 },
  ],

  // The build has one address of the API in it, and every worker has a server
  // of its own: the browser is led from the one to the other
  launchOptions: [
    async ({ launchOptions, server }, use) => {
      const rule = `MAP ${new URL(API_URL).host} 127.0.0.1:${String(server.port)}`;
      const args = [...(launchOptions.args ?? []), `--host-resolver-rules=${rule}`];
      await use({ ...launchOptions, args });
    },
    { scope: "worker" },
  ],

  seeded: [
    async ({ server }, use) => {
      await use(await server.reset());
    },
    { auto: true },
  ],

  rows: async ({ seeded }, use) => {
    const { testPrisma } = await import("@project/db/testing");
    const idOf = (person: Person): string => seeded[`${person}Id`];
    await use({
      user: async (name, serviceAccess) => {
        const email = `${name.toLowerCase().replaceAll(/\W+/g, ".")}@demo.local`;
        const { id } = await testPrisma.user.create({ data: { name, email, serviceAccess } });
        return id;
      },
      chat: async (title, members) => {
        const rows = PEOPLE.flatMap((person) => {
          const level = members[person];
          return level === undefined ? [] : [{ userId: idOf(person), level }];
        });
        const { id } = await testPrisma.chat.create({
          data: { title, memberCount: rows.length, members: { create: rows } },
        });
        return id;
      },
      messages: async (chatId, from, texts) => {
        const start = Date.now() - (texts.length - 1) * 60_000;
        await testPrisma.message.createMany({
          data: texts.map((text, index) => ({
            chatId,
            text,
            authorId: idOf(from),
            createdAt: new Date(start + index * 60_000),
          })),
        });
      },
      documents: async (titles) => {
        await testPrisma.document.createMany({
          data: titles.map((title) => ({ title, text: "", ownerId: seeded.adminId, acl: [] })),
        });
      },
      // ── quickdraw-experimental:start ──
      rename: async (person, name, image) => {
        await testPrisma.user.update({ where: { id: idOf(person) }, data: { name, image } });
      },
      board: async (title, others) => {
        const acl = PEOPLE.flatMap((person) => {
          const level = others[person];
          return level === undefined ? [] : [{ userId: idOf(person), level }];
        });
        const data = { title, ownerId: seeded.adminId, acl };
        const { id } = await testPrisma.board.create({ data });
        return id;
      },
      // ── quickdraw-experimental:end ──
      // ── quickdraw-game:start ──
      guest: async (name) => {
        const data = { name, email: `${name.toLowerCase()}@guest.local`, isGuest: true };
        const { id } = await testPrisma.user.create({ data });
        return id;
      },
      scores: async (runs, runners = 0) => {
        const { GLOBAL_WORLD_ID: worldId } = await import("@project/shared");
        const { testDb } = await import("@project/db/testing");
        const all = PEOPLE.flatMap((person) => {
          const bestLength = runs[person];
          return bestLength === undefined ? [] : [{ userId: idOf(person), bestLength }];
        });
        for (let number = 1; number <= runners; number += 1) {
          const name = `Runner ${String(number)}`;
          const data = { name, email: `runner${String(number)}@demo.local` };
          const { id: userId } = await testPrisma.user.create({ data });
          all.push({ userId, bestLength: 1000 - number });
        }
        for (const { userId, bestLength } of all) {
          // Written as the game does, so a page that is open hears of it
          await testDb.gameScore.upsert({
            where: { worldId_userId: { worldId, userId } },
            create: { worldId, userId, bestLength },
            update: { bestLength },
          });
        }
      },
      // ── quickdraw-game:end ──
    });
  },

  open: async (
    { browser, seeded, server, viewport, isMobile, hasTouch, locale, timezoneId, storageState },
    use,
  ) => {
    const windows: BrowserContext[] = [];
    const errors: string[] = [];
    const missing = new Set<string>();
    await use(async (who, path, hasToLog) => {
      const window = await browser.newContext({
        viewport,
        isMobile,
        hasTouch,
        locale,
        timezoneId,
        storageState,
      });
      windows.push(window);
      // ── quickdraw-experimental:start ──
      await window.addInitScript(countOnlyHands);
      // ── quickdraw-experimental:end ──
      if (who !== null) {
        const userId = typeof who === "string" ? seeded[`${who}Id`] : who.id;
        const value = await server.sessionFor(userId);
        await window.addCookies([{ name: "session", value, domain: "localhost", path: "/" }]);
      }
      if (hasToLog !== undefined) missing.add(hasToLog);
      const hears = (text: string): void => {
        if (hasToLog !== undefined && text.includes(hasToLog)) missing.delete(hasToLog);
        else errors.push(text);
      };
      await hearRefusals(window, hears);
      const page = await window.newPage();
      page.on("pageerror", (error) => {
        hears(error.message);
      });
      page.on("console", (message) => {
        const text = message.text();
        const isKnown = NETWORK_LOG.test(text) || POLICY_LOG.test(text);
        if (message.type() === "error" && !isKnown) hears(text);
      });
      await page.goto(addressOf(path));
      return page;
    });
    for (const window of windows) {
      // What a test's own route still has on its way when that ends is no error
      for (const page of window.pages()) await page.unrouteAll({ behavior: "ignoreErrors" });
      await window.close();
    }
    expect(errors, "what the pages logged as errors").toEqual([]);
    expect([...missing], "what they had to log, and didn't").toEqual([]);
  },
});

/** Where that page is. Every app has it at the same address. */
export function addressOf(path: string): string {
  return webUrl() + path;
}

/** Why a test is left out: the page it needs isn't in the app's list (reporter.ts counts them). */
export const NOT_BUILT = "not built: ";

/** The tests of a page. An app that lacks one of the pages they need leaves them out. */
export function describePage(
  page: AppPage | readonly AppPage[],
  title: string,
  tests: () => void,
): void {
  const needed = typeof page === "string" ? [page] : page;
  test.describe(`${needed[0] ?? ""}: ${title}`, () => {
    for (const each of needed) {
      test.skip(
        ({ app }) => app.pages !== "all" && !app.pages.includes(each),
        `${NOT_BUILT}${each}`,
      );
    }
    tests();
  });
}

export { expect };
