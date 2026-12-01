import { defineConfig } from "vite";

export default defineConfig({
  base: "/advertise/",
  server: {
    port: 5174,
    strictPort: true,
    proxy: { "/api": "http://localhost:3000" },
  },
});
