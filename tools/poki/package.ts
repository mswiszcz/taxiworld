import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gzipSync } from "node:zlib";
import { PUBLIC_CITIES } from "../../shared/src/constants.ts";
import { CITY_PACK_QUALITIES, cityPackFilename } from "../../shared/src/cityPack.ts";

const DATA_LEVEL_IDS = [...PUBLIC_CITIES, "school"] as const;
const BUNDLED_PACK_SOURCES = [
  ["london-westminster", "london"],
  ["school", "school"],
] as const;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const build = join(root, "client/dist-poki");
const zip = join(root, "dist/taxiworld-poki.zip");
const dataSourceDir = join(root, "shared/data");
const bakedDir = join(dataSourceDir, ".baked");
const bundleDataDir = join(build, "data");
const adsSourceDir = join(root, "server/ads");
const bundleAdsDir = join(build, "ads");

if (!existsSync(join(build, "index.html"))) {
  fail(`${build}/index.html is missing. Run the client build in poki mode first.`);
}

function bundleCityData(): void {
  rmSync(bundleDataDir, { recursive: true, force: true });
  mkdirSync(bundleDataDir, { recursive: true });
  const hashes: Record<string, string> = {};
  const packs: Record<string, string> = {};

  for (const id of DATA_LEVEL_IDS) {
    const src = join(dataSourceDir, `${id}.json`);
    if (!existsSync(src)) continue;
    const raw = readFileSync(src, "utf8");
    hashes[id] = createHash("sha256").update(raw).digest("base64url").slice(0, 22);
    copyFileSync(src, join(bundleDataDir, `${id}.json`));
  }

  for (const [id, dataId] of BUNDLED_PACK_SOURCES) {
    const hash = hashes[dataId];
    if (!hash) continue;
    for (const quality of CITY_PACK_QUALITIES) {
      const baseName = cityPackFilename(id, hash, quality);
      const gzName = `${baseName}.gz`;
      const gzPath = join(bakedDir, gzName);
      const brPath = join(bakedDir, `${baseName}.br`);
      if (existsSync(gzPath)) {
        copyFileSync(gzPath, join(bundleDataDir, gzName));
        packs[`${id}:${quality}`] = gzName;
      } else if (existsSync(brPath)) {
        const raw = brotliDecompressSync(readFileSync(brPath));
        writeFileSync(join(bundleDataDir, gzName), gzipSync(raw, { level: 9 }));
        packs[`${id}:${quality}`] = gzName;
      }
    }
  }

  writeFileSync(join(bundleDataDir, "manifest.json"), JSON.stringify({ hashes, packs }));
}

function bundleParodyAds(): void {
  rmSync(bundleAdsDir, { recursive: true, force: true });
  if (!existsSync(adsSourceDir)) return;
  mkdirSync(bundleAdsDir, { recursive: true });
  for (const name of readdirSync(adsSourceDir)) {
    if (name.startsWith("parody-") && name.endsWith(".webp")) {
      copyFileSync(join(adsSourceDir, name), join(bundleAdsDir, name));
    }
  }
}

bundleCityData();
bundleParodyAds();

function isDotPath(path: string): boolean {
  return path.split(sep).some((segment) => segment.startsWith("."));
}

const files = readdirSync(build, { recursive: true, withFileTypes: true }).filter(
  (entry) => entry.isFile() && !isDotPath(relative(build, join(entry.parentPath, entry.name))),
);
const sized = files.map((entry) => {
  const path = join(entry.parentPath, entry.name);
  return { path: relative(build, path), size: statSync(path).size };
});
const bytes = sized.reduce((sum, entry) => sum + entry.size, 0);

const CATEGORIES = [
  "js",
  "wasm",
  "css",
  "models",
  "textures",
  "vinyls",
  "fonts",
  "audio",
  "ads",
  "data",
  "other",
] as const;
type Category = (typeof CATEGORIES)[number];

function categoryOf(path: string): Category {
  const lower = path.toLowerCase();
  const top = lower.split(sep)[0] ?? "";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "js";
  if (lower.endsWith(".wasm")) return "wasm";
  if (lower.endsWith(".css")) return "css";
  if (top === "models" || lower.endsWith(".glb")) return "models";
  if (top === "textures" || lower.endsWith(".ktx2")) return "textures";
  if (top === "vinyls") return "vinyls";
  if (top === "fonts" || [".woff", ".woff2", ".ttf", ".otf"].some((ext) => lower.endsWith(ext)))
    return "fonts";
  if (
    top === "audio" ||
    [".mp3", ".ogg", ".wav", ".opus", ".m4a"].some((ext) => lower.endsWith(ext))
  )
    return "audio";
  if (top === "ads" || lower.endsWith(".webp")) return "ads";
  if (top === "data") return "data";
  return "other";
}

const breakdown = new Map<Category, number>();
for (const entry of sized) {
  const category = categoryOf(entry.path);
  breakdown.set(category, (breakdown.get(category) ?? 0) + entry.size);
}

mkdirSync(dirname(zip), { recursive: true });
rmSync(zip, { force: true });
try {
  execFileSync("zip", ["-9", "-r", "-X", "-q", zip, ".", "-x", "*/.*", ".*"], {
    cwd: build,
    stdio: "inherit",
  });
} catch (error) {
  const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
  fail(missing ? "The zip command is not installed." : `zip failed: ${String(error)}`);
}

console.log(`${zip}`);
console.log(`${files.length} files, ${bytes} bytes unpacked, ${statSync(zip).size} bytes zipped`);
for (const category of CATEGORIES) {
  const size = breakdown.get(category) ?? 0;
  if (size > 0) console.log(`  ${category}: ${Math.round(size / 1024)} KB`);
}
