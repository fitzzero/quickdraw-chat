import { defineConfig } from "tsup";

export default defineConfig((options) => ({
  entry: {
    index: "src/index.ts",
    testing: "src/testing.ts",
  },
  format: ["esm"],
  dts: true,
  sourcemap: true,
  // The dev server's watcher keeps dist filled: emptied on each rebuild, it
  // leaves whoever reads it then (a lint, the API) without types and code
  clean: !options.watch,
  // Bundle the generated Prisma client since it's TypeScript-only in Prisma 7
  noExternal: [/prisma\/generated/],
  external: ["@prisma/adapter-pg"],
}));
