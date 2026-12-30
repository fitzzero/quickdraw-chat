// How the standard app takes `@project/shared`: Vitest gets its real contracts, both clients work with a browser's
// build, and no page brings zod along. What is in that build, packages/shared/src/browser-build.test.ts looks at.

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSharedModule(value: unknown): value is SharedModule {
  return isRecord(value) && "contracts" in value && isRecord(value.contracts);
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

describe("@project/shared in the standard app", () => {
  it("keeps the real schemas in Vitest's Node/SSR module runner", () => {
    // Vitest runs jsdom suites through Vite's Node runner (which powers
    // `vitest.int.config.ts`'s in-process `startTestApp()` server), so direct
    // imports in Vitest get the real Zod contracts while whatever bundles for
    // a browser picks `"browser"`.
    expect(serverShared.chatContract.entity["~standard"].vendor).toBe("zod");
  });

  it("gives both clients of React contracts that they can take", async () => {
    const browserShared = await loadBrowserShared();

    // Both the real typed client and the mock client build cleanly from the browser contracts.
    const client = createQuickdrawClient(browserShared.contracts);
    expect(typeof client.chatService.useEntity).toBe("function");
    expect(typeof client.chatService.myChats.useCollection).toBe("function");
    expect(typeof client.userService.admin.adminUpdate.useMutation).toBe("function");

    const mock = createMockClient(browserShared.contracts);
    expect(typeof mock.chatService.createChat.mockResolvedValue).toBe("function");
    expect(typeof mock.userService.admin.adminMeta.mockResolvedValue).toBe("function");
  });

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
  });
});
