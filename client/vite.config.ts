import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { cityEditorPlugin } from "./src/dev/cityEditorEndpoint.ts";
import { mixSavePlugin } from "./src/dev/mixEndpoint.ts";

const MIX_FILE = fileURLToPath(new URL("./src/audio/mix.json", import.meta.url));
const DATA_DIR = fileURLToPath(new URL("../shared/data", import.meta.url));
const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));

const backend = process.env.TAXIWORLD_SERVER_URL ?? "http://localhost:3000";

export default defineConfig(({ command, mode }) => {
  const poki = mode === "poki";
  const serverUrl = loadEnv(mode, process.cwd(), "VITE_").VITE_SERVER_URL ?? "";
  if (poki && serverUrl === "" && command === "build") {
    throw new Error(
      "VITE_SERVER_URL is required for the poki build. For local QA run: VITE_SERVER_URL=http://localhost:3000 npm run build:poki",
    );
  }

  return {
    base: poki ? "./" : "/",
    plugins: [mixSavePlugin(MIX_FILE), cityEditorPlugin(DATA_DIR, ROOT_DIR)],
    define: {
      "import.meta.env.VITE_PLATFORM": JSON.stringify(poki ? "poki" : "web"),
      "import.meta.env.VITE_SERVER_URL": JSON.stringify(serverUrl),
    },
    server: {
      port: 5173,
      proxy: {
        "/api": backend,
        "/ws": { target: backend, ws: true },
      },
    },
    build: {
      outDir: poki ? "dist-poki" : "dist",
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: "three", test: /node_modules[\\/]three[\\/](?!examples)/ }],
          },
        },
      },
    },
  };
});
