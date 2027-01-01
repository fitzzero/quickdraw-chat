/**
 * PWA integration pins — static assertions over the standard app's code that
 * registers the service worker, declares the metadata and sets the headers.
 * What is in `public` has a test of its own (public-files.test.ts).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function read(relPath: string): string {
  return readFileSync(path.join(webRoot, relPath), "utf8");
}

describe("PWA", () => {
  it("registers the service worker from the provider tree", () => {
    expect(read("src/providers/index.tsx")).toContain("registerServiceWorker(");
  });

  it("declares standalone metadata without iOS translucent-status-bar quirks", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('manifest: "/site.webmanifest"');
    expect(layout).toContain("appleWebApp");
    // "black-translucent" shifts iOS fixed-position origins by the top inset
    expect(layout).toContain('statusBarStyle: "black"');
    expect(layout).not.toContain('statusBarStyle: "black-translucent"');
  });

  it("serves sw.js with a no-cache header so updates roll out", () => {
    const config = read("next.config.mjs");
    expect(config).toContain('source: "/sw.js"');
    expect(config).toContain("no-cache, no-store, must-revalidate");
  });
});
