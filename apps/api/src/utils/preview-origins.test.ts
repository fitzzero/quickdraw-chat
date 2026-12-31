import { describe, expect, it } from "vitest";
import { previewOrigins } from "./preview-origins.js";

const POD = "abc1def2ghi3jkl4mno5pqr6s";
const OTHER_POD = "zyx9wvu8tsr7qpo6nml5kji4h";

const isAllowed = (origin: string, env: NodeJS.ProcessEnv = {}): boolean =>
  previewOrigins({ NODE_ENV: "development", CONVEYOR_WORKSPACE_ID: POD, ...env }).some((one) =>
    one.test(origin),
  );

describe("the previews of a Conveyor pod", () => {
  it("lets its own previews in, on any port over https", () => {
    expect(isAllowed(`https://3000-${POD}-preview.example.net`)).toBe(true);
    expect(isAllowed(`https://6106-${POD}.preview.example.net`)).toBe(true);
  });

  it("refuses another pod's preview, plain http, and an address that only holds the id", () => {
    expect(isAllowed(`https://3000-${OTHER_POD}-preview.example.net`)).toBe(false);
    expect(isAllowed(`https://3000-${POD}x-preview.example.net`)).toBe(false);
    expect(isAllowed(`http://3000-${POD}-preview.example.net`)).toBe(false);
    expect(isAllowed(`https://evil.example.com/3000-${POD}-preview.example.net`)).toBe(false);
    expect(isAllowed(`https://evil-3000-${POD}-preview.example.net`)).toBe(false);
  });

  it("refuses them under any other NODE_ENV", () => {
    for (const NODE_ENV of ["production", "staging", undefined]) {
      expect(isAllowed(`https://3000-${POD}-preview.example.net`, { NODE_ENV })).toBe(false);
    }
  });

  it("knows no preview without an id, or with one of another shape", () => {
    for (const CONVEYOR_WORKSPACE_ID of [undefined, "", "short", `${POD}.*`]) {
      expect(previewOrigins({ NODE_ENV: "development", CONVEYOR_WORKSPACE_ID })).toEqual([]);
    }
  });
});
