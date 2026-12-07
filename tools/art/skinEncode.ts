import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { hashOf, packSkins, SKIN_WIDTHS, type SkinStamp } from "./skinSheet.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const { sheet } = JSON.parse(readFileSync(join(REPO, "shared/src/skins.json"), "utf8")) as {
  sheet: string;
};
const SOURCE = join(REPO, "tools/art/source", `${sheet}.png`);
const TEXTURES = join(REPO, "client/public/textures");

export function skinFiles(): { source: string; stamp: string; textures: string[] } {
  return {
    source: SOURCE,
    stamp: join(dirname(SOURCE), `${sheet}.stamp.json`),
    textures: SKIN_WIDTHS.map((width) => join(TEXTURES, `${sheet}-${width}.ktx2`)),
  };
}

export function currentStamp(): SkinStamp {
  const files = skinFiles();
  return {
    source: hashOf(readFileSync(files.source)),
    textures: Object.fromEntries(
      files.textures.map((path) => [path.slice(TEXTURES.length + 1), hashOf(readFileSync(path))]),
    ),
  };
}

function encode(): void {
  const files = skinFiles();
  const source = PNG.sync.read(readFileSync(files.source));
  const scratch = mkdtempSync(join(TEXTURES, ".staging-"));
  try {
    const packed = join(scratch, "packed.png");
    const image = new PNG({ width: source.width, height: source.height });
    image.data = Buffer.from(packSkins(source).data);
    writeFileSync(packed, PNG.sync.write(image));
    const staged = SKIN_WIDTHS.map((width, i) => {
      const out = join(scratch, `${width}.ktx2`);
      const size = `${width}x${(width * source.height) / source.width}`;
      execFileSync(join(REPO, "tools/art/ktx2.sh"), ["color", packed, out, size]);
      return [out, files.textures[i]!] as const;
    });
    for (const [from, to] of staged) renameSync(from, to);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  writeFileSync(files.stamp, `${JSON.stringify(currentStamp(), null, 2)}\n`);
  console.log(`skins: encoded ${sheet} at ${SKIN_WIDTHS.join(", ")}`);
}

if (import.meta.main) encode();
