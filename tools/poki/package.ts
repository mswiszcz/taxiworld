import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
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
