// Every drawing of the app is in its library.
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { library } from "./library";

it("has every drawing", async () => {
  // The build writes these into the code of the pages
  vi.stubGlobal("API_URL", "");
  vi.stubGlobal("LANDING", "{}");
  vi.stubGlobal("PUSH_KEY", "");
  const there = new Set<unknown>(Object.values(await library()).map(({ drawing }) => drawing));
  const missing: string[] = [];
  for (const file of globSync("src/**/*-drawing.ts")) {
    const { default: drawing } = await vi.importActual<{ default: unknown }>(resolve(file));
    if (!there.has(drawing)) missing.push(file);
  }
  expect(missing).toEqual([]);
});
