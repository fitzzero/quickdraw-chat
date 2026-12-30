// Pins this package's browser build (`"browser"` export condition), so contract schemas and `zod` never return to
// browser bundles, while everything else in it says the same as the real contracts.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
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

/** What a method's `output` descriptor looks like once schemas are replaced by a marker. */
function outputShape(output: unknown): unknown {
  if (isRecord(output) && "~standard" in output) return "<schema>";
  return output;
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

  it("emits zero zod imports or markers in dist/browser", () => {
    const jsFiles = readdirSync(browserDistDir).filter((name) => name.endsWith(".js"));
    expect(jsFiles.length).toBeGreaterThan(0);

    for (const file of jsFiles) {
      const code = readFileSync(path.join(browserDistDir, file), "utf8");
      expect(code, `${file} must not import zod`).not.toMatch(/from\s*["']zod["']/u);
      expect(code, `${file} must not contain Zod v4 runtime classes`).not.toContain("$Zod");
      expect(code, `${file} must not contain ZodError`).not.toContain("ZodError");
    }
  });

  it("a browser's build says the same as the real contracts, but for the schemas", async () => {
    const browserShared = await loadBrowserShared();

    expect(Object.keys(browserShared).sort()).toEqual(Object.keys(serverShared).sort());
    expect(Object.keys(browserShared.contracts)).toEqual(Object.keys(serverShared.contracts));
    expect(browserShared.chatContract.entity["~standard"].vendor).toBe("quickdraw-browser");

    // Every descriptor the typed client reads (`"entity"`, `nullable`, `listOf`,
    // `watch`, collections, events, streams, channels, fields) must match.
    for (const [serviceKey, serverContract] of Object.entries(serverShared.contracts)) {
      if (!isServiceKey(serviceKey)) throw new Error(`unexpected service ${serviceKey}`);
      const browserContract = browserShared.contracts[serviceKey];
      expect(browserContract.name).toBe(serverContract.name);
      expect(browserContract.fields).toEqual(serverContract.fields);
      expect(Object.keys(browserContract.projections)).toEqual(
        Object.keys(serverContract.projections),
      );
      expect(browserContract.collections).toEqual(serverContract.collections);
      expect(Object.keys(browserContract.events)).toEqual(Object.keys(serverContract.events));
      expect(Object.keys(browserContract.streams)).toEqual(Object.keys(serverContract.streams));
      expect(Object.keys(browserContract.channels)).toEqual(Object.keys(serverContract.channels));
      expect(Object.keys(browserContract.methods)).toEqual(Object.keys(serverContract.methods));

      const browserMethods: Record<string, unknown> = { ...browserContract.methods };
      for (const [methodName, serverMethod] of Object.entries(serverContract.methods)) {
        const browserMethod = browserMethods[methodName];
        if (!isRecord(browserMethod) || !isRecord(serverMethod)) {
          throw new Error(`missing method ${serviceKey}.${methodName}`);
        }
        expect(browserMethod.kind).toBe(serverMethod.kind);
        expect(outputShape(browserMethod.output)).toEqual(outputShape(serverMethod.output));
        expect(browserMethod.watch).toEqual(serverMethod.watch);
      }
    }
  });

  it("throws a clear error whenever code asks a browser stand-in to validate", async () => {
    const browserShared = await loadBrowserShared();
    const message = /Contract schemas are not sent to the browser/u;

    expect(() => browserShared.pushSubscriptionSchema.parse({})).toThrow(message);
    expect(() => browserShared.pushSubscriptionSchema.safeParse({})).toThrow(message);
    expect(() =>
      browserShared.chatContract.methods.createChat.input["~standard"].validate({ title: "Hi" }),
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
