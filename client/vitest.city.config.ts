import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { name: "city", environment: "node", include: ["src/**/*.city.test.ts"] },
});
