import { defineConfig } from "tsup";

export default defineConfig((options) => ({
  entry: [
    "src/index.ts",
    // ── quickdraw-experimental:start ──
    // A page's line to a board. It has the client in it, which no server needs
    "src/board-wire.ts",
    // ── quickdraw-experimental:end ──
  ],
  format: ["esm"],
  dts: true,
  // The dev server's watcher keeps dist filled: emptied on each rebuild, it
  // leaves whoever reads it then (a lint, the API) without types and code
  clean: !options.watch,
}));
