import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["shared", "server", "client", "client/vitest.city.config.ts", "portal", "tools"],
    maxWorkers: process.env.CI ? undefined : "25%",
  },
});
