import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "client",
    environment: "node",
    exclude: [...configDefaults.exclude, "**/*.city.test.ts"],
  },
});
