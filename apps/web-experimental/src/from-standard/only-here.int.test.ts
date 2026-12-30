// What this app takes from the standard one comes through this folder, and for the scripts through scripts/standard.ts.
// So a project that has this app alone only has to bring these files along.
import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const DOORS = /^(?:src\/from-standard\/|scripts\/standard\.ts$)/u;

it("nothing else reaches over into the standard app", () => {
  const files = globSync("{src,scripts}/**/*.ts").filter((file) => !DOORS.test(file));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((file) => /(?:\.\.\/)+web\//u.test(readFileSync(file, "utf8")))).toEqual([]);
});
