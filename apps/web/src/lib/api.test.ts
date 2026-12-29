// Which API a page calls: the baked address, or the one beside a Conveyor
// preview, in development only.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { previewApiUrl } from "./preview";

const POD = "abc1def2ghi3jkl4mno5pqr6s";
const LOCAL = "http://localhost:4000";
/** The API's, which is another one in an app that was given its own. */
const { port: PORT } = new URL(LOCAL);

describe("previewApiUrl", () => {
  it("gives a preview's own name with the API's port", () => {
    expect(previewApiUrl(LOCAL, `3000-${POD}-preview.example.net`)).toBe(
      `https://${PORT}-${POD}-preview.example.net`,
    );
    expect(previewApiUrl("http://localhost:4010", `3000-${POD}.preview.example.net`)).toBe(
      `https://4010-${POD}.preview.example.net`,
    );
  });

  it("takes the API's usual port for an address without one", () => {
    expect(previewApiUrl("https://api.example.com", `3000-${POD}-preview.example.net`)).toBe(
      `https://${PORT}-${POD}-preview.example.net`,
    );
  });

  it("knows no preview at localhost or an ordinary domain", () => {
    for (const host of [
      "localhost",
      "127.0.0.1",
      "app.example.com",
      "3000-short.example.net",
      `${POD}-preview.example.net`,
    ]) {
      expect(previewApiUrl(LOCAL, host)).toBeUndefined();
    }
  });
});

describe("API_URL", () => {
  /** API_URL as a page at `hostname` has it. */
  async function apiUrlAt(hostname: string): Promise<string> {
    vi.stubGlobal("window", { location: { hostname } });
    return (await import("./api")).API_URL;
  }

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_API_URL", LOCAL);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is beside the preview in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await apiUrlAt(`3000-${POD}-preview.example.net`)).toBe(
      `https://${PORT}-${POD}-preview.example.net`,
    );
  });

  it("is the baked address at localhost and at an ordinary domain", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await apiUrlAt("localhost")).toBe(LOCAL);
    vi.resetModules();
    expect(await apiUrlAt("app.example.com")).toBe(LOCAL);
  });

  it("is the baked address in a production build, at a preview's host too", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await apiUrlAt(`3000-${POD}-preview.example.net`)).toBe(LOCAL);
  });
});
