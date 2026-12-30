// Which API a page calls: the baked address, or the one beside a Conveyor
// preview, in development only.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const POD = "abc1def2ghi3jkl4mno5pqr6s";
const LOCAL = "http://localhost:4000";
/** The API's, which is another one in an app that was given its own. */
const { port: PORT } = new URL(LOCAL);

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
