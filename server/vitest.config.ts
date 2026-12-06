import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "server",
    environment: "node",
    globalSetup: "src/test/globalSetup.ts",
    hookTimeout: 30_000,
    testTimeout: 15_000,
  },
});
