import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Only there to end what hangs (.claude/rules/testing-patterns.md). One test bundles a contract for real
    testTimeout: 60_000,
  },
});
