import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "tsup";

const entry = [
  "src/index.ts",
  // ── quickdraw-experimental:start ──
  // A page's line to a board. It has the client in it, which no server needs
  "src/board-wire.ts",
  // ── quickdraw-experimental:end ──
];

const zodBrowserPath = resolve(import.meta.dirname, "src/zod-browser.ts");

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
      entry,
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
      noExternal: ["zod"],
      esbuildPlugins: [
        {
          name: "zod-browser-stand-in",
          setup(build) {
            build.onResolve({ filter: /^zod$/ }, () => ({ path: zodBrowserPath }));
          },
        },
      ],
    },
  ];
});
