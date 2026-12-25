import { defineConfig } from "tsup";

export default defineConfig((options) => ({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  // The dev server's watcher keeps dist filled: emptied on each rebuild, it
  // leaves whoever reads it then (a lint, the API) without types and code
  clean: !options.watch,
}));
