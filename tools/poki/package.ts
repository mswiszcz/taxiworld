import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const build = join(root, "client/dist-poki");
const zip = join(root, "dist/taxiworld-poki.zip");

if (!existsSync(join(build, "index.html"))) {
  fail(`${build}/index.html is missing. Run the client build in poki mode first.`);
}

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
