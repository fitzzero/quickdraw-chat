import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { forPages } from "@fitzzero/quickdraw-core/bundler";
import { defineConfig } from "tsup";

const entry = [
  "src/index.ts",
  // ── quickdraw-experimental:start ──
  // A page's line to a board. It has the client in it, which no server needs
  "src/board-wire.ts",
  // ── quickdraw-experimental:end ──
];

export default defineConfig((options) => {
  // The dev server's watcher keeps dist filled: emptied on each rebuild, it
  // leaves whoever reads it then (a lint, the API) without types and code.
  // One-shot builds clear dist once up front so the two parallel builds below
  // never clear each other's files.
  if (!options.watch) {
    rmSync(resolve(import.meta.dirname, "dist"), { recursive: true, force: true });
  }

  return [
    {
      entry: [
        ...entry,
        // ── quickdraw-game:start ──
        // What a browser gets with its schemas, so it has no build of its own below
        "src/checked.ts",
        // ── quickdraw-game:end ──
      ],
      outDir: "dist",
      format: ["esm"],
      dts: true,
      clean: false,
    },
    {
      entry,
      outDir: "dist/browser",
      format: ["esm"],
      dts: false,
      clean: false,
      // A page gets of a contract what the client reads: no schema, and no description
      esbuildPlugins: [forPages.esbuild({ contracts: "src" })],
    },
  ];
});
