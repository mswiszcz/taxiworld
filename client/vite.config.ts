import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";

const PORTALS = ["crazygames", "poki"] as const;
const backend = process.env.TAXIWORLD_SERVER_URL ?? "http://localhost:3000";

const BASIS_TYPES = new Map([
  ["basis_transcoder.js", "text/javascript"],
  ["basis_transcoder.wasm", "application/wasm"],
]);
const BASIS_DIR = dirname(
  createRequire(import.meta.url).resolve("three/examples/jsm/libs/basis/basis_transcoder.js"),
);

function basisTranscoder(): Plugin {
  return {
    name: "basis-transcoder",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.startsWith("/basis/") ? req.url.slice("/basis/".length) : undefined;
        const type = name === undefined ? undefined : BASIS_TYPES.get(name);
        if (name === undefined || type === undefined || req.method !== "GET") return next();
        res.setHeader("Content-Type", type);
        res.end(readFileSync(join(BASIS_DIR, name)));
      });
    },
    generateBundle() {
      for (const name of BASIS_TYPES.keys()) {
        this.emitFile({
          type: "asset",
          fileName: `basis/${name}`,
          source: readFileSync(join(BASIS_DIR, name)),
        });
      }
    },
  };
}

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
    plugins: [basisTranscoder()],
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
