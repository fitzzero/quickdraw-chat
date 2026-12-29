import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/mcp-server.ts", "src/mcp-bootstrap.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  // ── quickdraw-experimental:start ──
  // It comes as TypeScript, which Node refuses inside node_modules
  noExternal: ["@fitzzero/quickdraw-ui"],
  // ── quickdraw-experimental:end ──
});
