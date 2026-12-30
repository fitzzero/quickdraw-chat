// Pins this package's browser build (`"browser"` export condition): of a contract, a page gets what the client reads,
// and neither a schema nor a description. All else in here says the same as on the server.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { factsOf } from "@fitzzero/quickdraw-core/testing";
import { describe, expect, it } from "vitest";
import * as serverShared from "./index.js";

const sharedRoot = path.resolve(import.meta.dirname, "..");
const browserDistDir = path.join(sharedRoot, "dist/browser");

type SharedModule = typeof serverShared;
type ServiceKey = keyof SharedModule["contracts"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSharedModule(value: unknown): value is SharedModule {
  return isRecord(value) && "contracts" in value && isRecord(value.contracts);
}

function isServiceKey(key: string): key is ServiceKey {
  return Object.hasOwn(serverShared.contracts, key);
}

async function loadBrowserShared(): Promise<SharedModule> {
  const browserUrl = pathToFileURL(path.join(browserDistDir, "index.js")).href;
  const loaded: unknown = await import(browserUrl);
  if (!isSharedModule(loaded))
    throw new Error("expected dist/browser/index.js to export contracts");
  return loaded;
}

/** What a contract says about itself and its members. A schema has descriptions of its own, and is left out here. */
function descriptionsIn(value: unknown): string[] {
  if (!isRecord(value) || "~standard" in value) return [];
  const own = typeof value.describe === "string" ? [value.describe] : [];
  return [...own, ...Object.values(value).flatMap(descriptionsIn)];
}

describe("@project/shared browser build", () => {
  it("gives a browser its own build under every address but the checked one", () => {
    const manifest: unknown = JSON.parse(
      readFileSync(path.join(sharedRoot, "package.json"), "utf8"),
    );
    if (!isRecord(manifest) || !isRecord(manifest.exports)) {
      throw new Error("expected packages/shared/package.json to declare exports");
    }

    for (const [subpath, target] of Object.entries(manifest.exports)) {
      if (!isRecord(target)) throw new Error(`expected exports["${subpath}"] to be an object`);
      const { types: _types, ...conditions } = target;
      const file = subpath === "." ? "index" : subpath.slice("./".length);
      // Whoever asks takes the first one that fits, so a browser's comes first
      expect(Object.entries(conditions), subpath).toEqual([
        ...(subpath === "./checked" ? [] : [["browser", `./dist/browser/${file}.js`]]),
        ["import", `./dist/${file}.js`],
      ]);
    }
  });

  it("has neither zod nor a contract's description in it", () => {
    const jsFiles = readdirSync(browserDistDir).filter((name) => name.endsWith(".js"));
    expect(jsFiles.length).toBeGreaterThan(0);
    // A bundler writes quotes and signs its own way, so this looks for the first plain words of each
    const words = Object.values(serverShared.contracts)
      .flatMap(descriptionsIn)
      .flatMap((one) => /[\w ,]{12,}/u.exec(one)?.[0] ?? []);
    expect(words.length).toBeGreaterThan(50);

    for (const file of jsFiles) {
      const code = readFileSync(path.join(browserDistDir, file), "utf8");
      expect(code, `${file} must not import zod`).not.toMatch(/from\s*["']zod/u);
      expect(code, `${file} must not contain Zod v4 runtime classes`).not.toMatch(
        /\$Zod|ZodError/u,
      );
      expect(
        words.filter((one) => code.includes(one)),
        `${file} must not describe a contract`,
      ).toEqual([]);
    }
  });

  it("says the same as the real contracts in all that the client reads", async () => {
    const browserShared = await loadBrowserShared();

    expect(Object.keys(browserShared).sort()).toEqual(Object.keys(serverShared).sort());
    expect(Object.keys(browserShared.contracts)).toEqual(Object.keys(serverShared.contracts));
    for (const [serviceKey, serverContract] of Object.entries(serverShared.contracts)) {
      if (!isServiceKey(serviceKey)) throw new Error(`unexpected service ${serviceKey}`);
      const browserContract = browserShared.contracts[serviceKey];
      expect(factsOf(browserContract), serviceKey).toEqual(factsOf(serverContract));
    }
  });

  it("keeps a contract's numbers, but neither its fields nor its descriptions", async () => {
    const { messageContract, userContract } = await loadBrowserShared();
    const { limit } = serverShared.messageContract.collections.byChat;

    expect(limit).toBeGreaterThan(0);
    expect(messageContract.collections.byChat.limit).toBe(limit);
    // Who may read which field is the server's matter
    expect(serverShared.userContract.fields).toHaveProperty("email");
    expect(userContract.fields).toEqual({});
    expect(serverShared.messageContract.methods.postMessage).toHaveProperty("describe");
    expect(messageContract.methods.postMessage).not.toHaveProperty("describe");
  });

  it("throws a clear error whenever code asks a schema, which a page has only by name", async () => {
    const { chatContract, pushSubscriptionSchema } = await loadBrowserShared();
    const message = /Contract schemas are not sent to the browser/u;

    expect(() => pushSubscriptionSchema.parse({})).toThrow(message);
    expect(() => pushSubscriptionSchema.safeParse({})).toThrow(message);
    expect(() =>
      chatContract.methods.createChat.input["~standard"].validate({ title: "Hi" }),
    ).toThrow(message);
  });

  // ── quickdraw-game:start ──
  it("has the game's real schemas under the checked address, for whoever hosts a party", async () => {
    const url = pathToFileURL(path.join(sharedRoot, "dist/checked.js")).href;
    const checked: unknown = await import(url);
    expect(checked).toHaveProperty("gameContract.name", "gameService");
    const { partyInput } = serverShared.gameContract.channels;
    expect(partyInput.payload["~standard"].vendor).toBe("zod");
    expect(checked).toHaveProperty(
      ["gameContract", "channels", "partyInput", "payload"],
      partyInput.payload,
    );
  });
  // ── quickdraw-game:end ──

  it("checks access levels with a plain guard instead of zod", () => {
    expect(serverShared.isAccessLevel("Public")).toBe(true);
    expect(serverShared.isAccessLevel("Read")).toBe(true);
    expect(serverShared.isAccessLevel("Moderate")).toBe(true);
    expect(serverShared.isAccessLevel("Admin")).toBe(true);
    expect(serverShared.isAccessLevel("Owner")).toBe(false);
    expect(serverShared.isAccessLevel("")).toBe(false);
    expect(serverShared.isAccessLevel(null)).toBe(false);
    expect(serverShared.isAccessLevel(undefined)).toBe(false);
  });

  // ── quickdraw-experimental:start ──
  it("has a page's line to a board under its own address, too", async () => {
    const boardWireUrl = pathToFileURL(path.join(browserDistDir, "board-wire.js")).href;
    const browserBoardWire: unknown = await import(boardWireUrl);
    expect(isRecord(browserBoardWire) && typeof browserBoardWire.BoardWire === "function").toBe(
      true,
    );
  });
  // ── quickdraw-experimental:end ──
});
