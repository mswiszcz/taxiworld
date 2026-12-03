import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { uploadVerdict } from "./limits.ts";

const TARGETS = ["crazygames", "poki"] as const;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const target = TARGETS.find((candidate) => candidate === process.argv[2]);
if (!target) fail(`Usage: node tools/crazygames/package.ts <${TARGETS.join("|")}>`);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const build = join(root, `client/dist-${target}`);
const zip = join(root, `dist/taxiworld-${target}.zip`);

if (!existsSync(join(build, "index.html"))) {
  fail(`${build}/index.html is missing. Run the client build in ${target} mode first.`);
}

const files = readdirSync(build, { recursive: true, withFileTypes: true }).filter((entry) =>
  entry.isFile(),
);
const bytes = files.reduce(
  (sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size,
  0,
);

mkdirSync(dirname(zip), { recursive: true });
rmSync(zip, { force: true });
try {
  execFileSync("zip", ["-r", "-X", "-q", zip, "."], { cwd: build, stdio: "inherit" });
} catch (error) {
  const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
  fail(missing ? "The zip command is not installed." : `zip failed: ${String(error)}`);
}

console.log(`${zip}`);
console.log(`${files.length} files, ${bytes} bytes unpacked, ${statSync(zip).size} bytes zipped`);

if (target === "crazygames") {
  const { errors, warnings } = uploadVerdict({ bytes, files: files.length });
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  if (errors.length > 0) fail(errors.map((error) => `error: ${error}`).join("\n"));
}
