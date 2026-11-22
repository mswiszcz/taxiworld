import { defineConfig } from "vite";

const backend = process.env.TAXIWORLD_SERVER_URL ?? "http://localhost:3000";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/api": backend,
      "/ws": { target: backend, ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "three", test: /node_modules[\\/]three[\\/](?!examples)/ }],
        },
      },
    },
  },
});
