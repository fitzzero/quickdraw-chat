// Pins `@project/shared`'s browser build (`"browser"` export condition) so
// contract schemas and `zod` never return to browser bundles, while the typed
// client, mock client, admin kit descriptors and plain browser guards keep
// working unchanged.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createQuickdrawClient } from "@fitzzero/quickdraw-core/client";
import { createMockClient } from "@fitzzero/quickdraw-core/testing/client";
import * as serverShared from "@project/shared";
import { describe, expect, it } from "vitest";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = path.resolve(webRoot, "../..");
const sharedRoot = path.join(repoRoot, "packages/shared");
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

function walkTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist") {
        continue;
      }
      files.push(...walkTsFiles(full));
    } else if (/\.(?:ts|tsx)$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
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

  it("keeps the real schemas in Vitest's Node/SSR module runner while the browser build carries stand-ins", async () => {
    // Vitest runs jsdom suites through Vite's Node runner (which powers
    // `vitest.int.config.ts`'s in-process `startTestApp()` server), so direct
    // imports in Vitest get the real Zod contracts while whatever bundles for
    // a browser picks `"browser"`.
    expect(serverShared.chatContract.entity["~standard"].vendor).toBe("zod");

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

    // Both the real typed client and the mock client build cleanly from the browser contracts.
    const client = createQuickdrawClient(browserShared.contracts);
    expect(typeof client.chatService.useEntity).toBe("function");
    expect(typeof client.chatService.myChats.useCollection).toBe("function");
    expect(typeof client.userService.admin.adminUpdate.useMutation).toBe("function");

    const mock = createMockClient(browserShared.contracts);
    expect(typeof mock.chatService.createChat.mockResolvedValue).toBe("function");
    expect(typeof mock.userService.admin.adminMeta.mockResolvedValue).toBe("function");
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
  it("checks what a board says of one's level with a plain guard, too", async () => {
    const boardWireUrl = pathToFileURL(path.join(browserDistDir, "board-wire.js")).href;
    const browserBoardWire: unknown = await import(boardWireUrl);
    expect(isRecord(browserBoardWire) && typeof browserBoardWire.BoardWire === "function").toBe(
      true,
    );

    expect(serverShared.parseBoardLevel({ id: "board-1", canDraw: true })).toEqual({
      id: "board-1",
      canDraw: true,
    });
    expect(serverShared.parseBoardLevel({ id: "board-1", canDraw: false })).toEqual({
      id: "board-1",
      canDraw: false,
    });
    expect(() => serverShared.parseBoardLevel({ id: "board-1" })).toThrow(TypeError);
    expect(() => serverShared.parseBoardLevel({ id: 42, canDraw: true })).toThrow(TypeError);
    expect(() => serverShared.parseBoardLevel(null)).toThrow(TypeError);
  });
  // ── quickdraw-experimental:end ──

  it("keeps direct zod imports out of browser app sources outside /discord", () => {
    const webSources = walkTsFiles(path.join(webRoot, "src")).filter(
      (file) => !file.includes(`${path.sep}discord${path.sep}`),
    );
    for (const file of webSources) {
      const source = readFileSync(file, "utf8");
      expect(source, `${path.relative(repoRoot, file)} must not import zod`).not.toMatch(
        /from\s*["']zod["']/u,
      );
    }

    // ── quickdraw-experimental:start ──
    const expSources = walkTsFiles(path.join(repoRoot, "apps/web-experimental/src"));
    for (const file of expSources) {
      const source = readFileSync(file, "utf8");
      expect(source, `${path.relative(repoRoot, file)} must not import zod`).not.toMatch(
        /from\s*["']zod["']/u,
      );
    }
    // ── quickdraw-experimental:end ──
  });
});
