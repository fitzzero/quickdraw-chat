/**
 * What every browser test starts with. quickdraw's `test` has a server and a database of its worker's own
 * (`server`), the demo's rows (`seeded`), and pages that fail the test when they log an error, or when the
 * browser refuses them something (`open`). This adds what is Starter's: which app and look it's about, more
 * rows, and the boards.
 */

import { browserTest, expect, webUrl } from "@fitzzero/quickdraw-core/testing/browser";
import type { DemoRows } from "@project/db/testing";
import type { AccessLevel } from "@project/shared";
import type { app as api } from "../api/src/app.js";
import { STANDARD, type App, type AppPage } from "./apps.js";
// ── quickdraw-experimental:start ──
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import type { BrowserContext } from "playwright/test";
import type { LookName } from "../web-experimental/src/looks/names.js";
import type { Boards } from "./board-server.js";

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
// Before the API's modules load, which quickdraw's `server` does before any fixture of this file
readCommitOfUi();

/**
 * Playwright asks a page everything as if somebody had just pressed something there, and
 * quickdraw-ui leaves whoever has done that where they are. So only what a test presses counts.
 */
function countOnlyHands(): void {
  // In a tab that a link has opened, Playwright runs this twice
  if (Object.hasOwn(navigator, "userActivation")) return;
  const now = { hasBeenActive: false, isActive: false };
  const press = ({ isTrusted }: Event): void => {
    now.hasBeenActive ||= isTrusted;
  };
  for (const name of ["pointerdown", "keydown"]) addEventListener(name, press, true);
  Object.defineProperty(navigator, "userActivation", { value: now });
}

/**
 * A page tells its test what the browser has refused it, because the page's own policy doesn't allow that. What a policy
 * only reports stops nothing, so it doesn't count. The pages that `open` opens do that by themselves. This is for
 * Playwright's own `page`, with which a test sees a page before it loads.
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
// ── quickdraw-experimental:end ──

/** The demo's people. Their rights: packages/db/src/demo.ts. */
const PEOPLE = ["admin", "moderator", "user"] as const;
export type Person = (typeof PEOPLE)[number];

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
  rows: Rows;
  // ── quickdraw-experimental:start ──
  /** The boards of the server. Ask for it before `open`, so that the pages close first. */
  boards: Boards;
  // ── quickdraw-experimental:end ──
}

export const test = browserTest<typeof api, DemoRows>().extend<ProjectOptions & EachTest>({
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
  browser: [
    async ({ browser }, use) => {
      // Every window gets it before its first page, also those that `open` opens
      browser.on("context", (window) => void window.addInitScript(countOnlyHands));
      await use(browser);
    },
    { scope: "worker" },
  ],
  context: async ({ context }, use) => {
    const refusals: string[] = [];
    await hearRefusals(context, (refusal) => refusals.push(refusal));
    await use(context);
    expect(refusals, "what the browser refused the pages").toEqual([]);
  },
  boards: async ({ server }, use) => {
    const { Boards: BoardsOfServer } = await import("./board-server.js");
    const boards = new BoardsOfServer(server);
    await use(boards);
    await boards.end();
  },
  // ── quickdraw-experimental:end ──

  rows: async ({ seeded, server }, use) => {
    const { prisma } = server.database;
    const idOf = (person: Person): string => seeded[`${person}Id`];
    await use({
      user: async (name, serviceAccess) => {
        const email = `${name.toLowerCase().replaceAll(/\W+/g, ".")}@demo.local`;
        const { id } = await prisma.user.create({ data: { name, email, serviceAccess } });
        return id;
      },
      chat: async (title, members) => {
        const rows = PEOPLE.flatMap((person) => {
          const level = members[person];
          return level === undefined ? [] : [{ userId: idOf(person), level }];
        });
        const { id } = await prisma.chat.create({
          data: { title, memberCount: rows.length, members: { create: rows } },
        });
        return id;
      },
      messages: async (chatId, from, texts) => {
        const start = Date.now() - (texts.length - 1) * 60_000;
        await prisma.message.createMany({
          data: texts.map((text, index) => ({
            chatId,
            text,
            authorId: idOf(from),
            createdAt: new Date(start + index * 60_000),
          })),
        });
      },
      documents: async (titles) => {
        await prisma.document.createMany({
          data: titles.map((title) => ({ title, text: "", ownerId: seeded.adminId, acl: [] })),
        });
      },
      // ── quickdraw-experimental:start ──
      rename: async (person, name, image) => {
        await prisma.user.update({ where: { id: idOf(person) }, data: { name, image } });
      },
      board: async (title, others) => {
        const acl = PEOPLE.flatMap((person) => {
          const level = others[person];
          return level === undefined ? [] : [{ userId: idOf(person), level }];
        });
        const data = { title, ownerId: seeded.adminId, acl };
        const { id } = await prisma.board.create({ data });
        return id;
      },
      // ── quickdraw-experimental:end ──
      // ── quickdraw-game:start ──
      guest: async (name) => {
        const data = { name, email: `${name.toLowerCase()}@guest.local`, isGuest: true };
        const { id } = await prisma.user.create({ data });
        return id;
      },
      scores: async (runs, runners = 0) => {
        const { GLOBAL_WORLD_ID: worldId } = await import("@project/shared");
        const { db } = server.database;
        const all = PEOPLE.flatMap((person) => {
          const bestLength = runs[person];
          return bestLength === undefined ? [] : [{ userId: idOf(person), bestLength }];
        });
        for (let number = 1; number <= runners; number += 1) {
          const name = `Runner ${String(number)}`;
          const data = { name, email: `runner${String(number)}@demo.local` };
          const { id: userId } = await prisma.user.create({ data });
          all.push({ userId, bestLength: 1000 - number });
        }
        for (const { userId, bestLength } of all) {
          // Written as the game does, so a page that is open hears of it
          await db.gameScore.upsert({
            where: { worldId_userId: { worldId, userId } },
            create: { worldId, userId, bestLength },
            update: { bestLength },
          });
        }
      },
      // ── quickdraw-game:end ──
    });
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
