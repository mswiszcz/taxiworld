import { defineConfig, loadEnv } from "vite";

const PORTALS = ["crazygames", "poki"] as const;
const backend = process.env.TAXIWORLD_SERVER_URL ?? "http://localhost:3000";

export default defineConfig(({ command, mode }) => {
  const portal = PORTALS.find((candidate) => candidate === mode);
  const serverUrl = loadEnv(mode, process.cwd(), "VITE_").VITE_SERVER_URL ?? "";
  if (portal && serverUrl === "" && command === "build") {
    throw new Error(
      `VITE_SERVER_URL is required for the ${portal} build. For local QA run: VITE_SERVER_URL=http://localhost:3000 npm run build:${portal}`,
    );
  }

  return {
    base: portal ? "./" : "/",
    define: {
      "import.meta.env.VITE_PLATFORM": JSON.stringify(portal ?? "web"),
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
      outDir: portal ? `dist-${portal}` : "dist",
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
