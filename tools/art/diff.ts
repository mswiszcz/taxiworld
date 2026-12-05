import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PNG } from "pngjs";
import { contactSheet, difference, type Difference, type Image } from "./imageDiff.ts";

const PANEL = { width: 800, height: 450 };

function readPng(path: string): Image {
  const png = PNG.sync.read(readFileSync(path));
  return { width: png.width, height: png.height, data: png.data };
}

function writePng(path: string, { width, height, data }: Image): void {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data);
  writeFileSync(path, PNG.sync.write(png));
}

function reference(dir: string | undefined, name: string): Image | undefined {
  const path = dir && join(dir, `${name.split("-")[0]}.png`);
  return path && existsSync(path) ? readPng(path) : undefined;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { reference: { type: "string" }, out: { type: "string" } },
});
const [beforeDir, afterDir] = positionals;
if (!beforeDir || !afterDir) {
  console.error(
    "usage: node tools/art/diff.ts <before-dir> <after-dir> [--reference dir] [--out dir]",
  );
  process.exit(2);
}
const out = values.out ?? join(afterDir, "diff");
mkdirSync(out, { recursive: true });
const report: Record<string, Difference | "missing before"> = {};
for (const name of readdirSync(afterDir)
  .filter((file) => file.endsWith(".png"))
  .sort()) {
  const beforePath = join(beforeDir, name);
  if (!existsSync(beforePath)) {
    report[name] = "missing before";
    continue;
  }
  const before = readPng(beforePath);
  const after = readPng(join(afterDir, name));
  report[name] = difference(before, after);
  const panels = [reference(values.reference, name), before, after];
  writePng(join(out, name), contactSheet(panels, PANEL.width, PANEL.height));
}
writeFileSync(join(out, "diff.json"), `${JSON.stringify(report, null, 2)}\n`);
for (const [name, result] of Object.entries(report)) {
  const line =
    typeof result === "string"
      ? result
      : `RMSE ${result.rmse.toFixed(4)}, changed ${(result.changedShare * 100).toFixed(2)} %`;
  console.log(`${name}: ${line}`);
}
console.log(`contact sheets (reference | before | after) in ${out}`);
