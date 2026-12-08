import { defineConfig, loadEnv } from "vite";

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
