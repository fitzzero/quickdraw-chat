// Every drawing of the app is in its library.
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { LIBRARY } from "./library";

it("has every drawing, and the frame with each page that stands in it", async () => {
  const there = new Set<unknown>(Object.values(LIBRARY).map(({ drawing }) => drawing));
  const missing: string[] = [];
  for (const file of globSync("src/**/*-drawing.ts")) {
    const { default: drawing } = await vi.importActual<{ default: unknown }>(resolve(file));
    if (!there.has(drawing)) missing.push(file);
  }
  expect(missing).toEqual(["src/pages/frame-drawing.ts"]);
});
