/**
 * The files in `public` that make the app installable and push-capable: the
 * manifest, the icons and the service worker. These catch the silent
 * regressions (manifest field dropped, SW line changed) that no unit test
 * would notice and no reviewer reliably spots.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const publicDir = path.join(webRoot, "public");

function read(relPath: string): string {
  return readFileSync(path.join(webRoot, relPath), "utf8");
}

/** Whether a parsed JSON value is an object, read by field name. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("The files in public", () => {
  it("has a valid installable web app manifest", () => {
    const manifest: unknown = JSON.parse(read("public/site.webmanifest"));
    if (!isRecord(manifest)) throw new Error("expected the manifest to be a JSON object");

    expect(manifest.id).toBe("/");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.theme_color).toBeTruthy();
    expect(manifest.background_color).toBeTruthy();

    const icons: unknown[] = Array.isArray(manifest.icons) ? manifest.icons : [];
    expect(
      icons.some(
        (i) =>
          isRecord(i) &&
          i.sizes === "192x192" &&
          typeof i.purpose === "string" &&
          i.purpose.includes("maskable"),
      ),
    ).toBe(true);
    expect(icons.some((i) => isRecord(i) && i.sizes === "512x512")).toBe(true);
  });

  it("ships every icon the manifest and metadata reference", () => {
    for (const icon of [
      "web-app-manifest-192x192.png",
      "web-app-manifest-512x512.png",
      "apple-touch-icon.png",
      "favicon-96x96.png",
      "favicon.ico",
      "favicon.svg",
    ]) {
      expect(existsSync(path.join(publicDir, icon)), `missing public/${icon}`).toBe(true);
    }
  });

  it("has a service worker that loads quickdraw's from the API", () => {
    const sw = read("public/sw.js");
    expect(sw).toContain(
      'const api = new URL(location.href).searchParams.get("apiUrl") || location.origin;',
    );
    expect(sw).toContain('importScripts(new URL("/api/push/sw.js", api).href);');
  });
});
