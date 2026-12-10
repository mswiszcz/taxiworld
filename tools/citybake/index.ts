import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import {
  CITY_PACK_QUALITIES,
  CITY_PACK_VERSION,
  PACK_LEVEL_IDS,
  SCHOOL_LEVEL_ID,
  cityPackFilename,
  districtVisualCity,
  isDistrict,
  levelDataId,
  withFlatBridgesDemoted,
  type CityData,
  type PackLevelId,
} from "@taxiworld/shared";
import { bakeCityPack } from "../../client/src/render/cityPack.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DATA_DIR = join(ROOT, "shared/data");
const BAKED_DIR = join(DATA_DIR, ".baked");

function parseArgs(argv: readonly string[]): { force: boolean; levels: PackLevelId[] } {
  const force = argv.includes("--force");
  const requested = argv.filter((arg) => arg !== "--force");
  if (requested.length === 0) return { force, levels: [...PACK_LEVEL_IDS] };
  const levels: PackLevelId[] = [];
  for (const arg of requested) {
    if (!(PACK_LEVEL_IDS as readonly string[]).includes(arg)) {
      throw new Error(`Unknown level "${arg}". Expected one of: ${PACK_LEVEL_IDS.join(", ")}`);
    }
    levels.push(arg as PackLevelId);
  }
  return { force, levels };
}

function belongsToOtherLevel(entry: string, id: PackLevelId): boolean {
  return PACK_LEVEL_IDS.some(
    (other) => other !== id && other.startsWith(`${id}-`) && entry.startsWith(`${other}-`),
  );
}

function removeStale(id: PackLevelId, activePrefix: string): void {
  if (!existsSync(BAKED_DIR)) return;
  for (const entry of readdirSync(BAKED_DIR)) {
    if (
      entry.startsWith(`${id}-`) &&
      !belongsToOtherLevel(entry, id) &&
      !entry.startsWith(activePrefix)
    ) {
      unlinkSync(join(BAKED_DIR, entry));
    }
  }
}

function main(): void {
  const { force, levels } = parseArgs(process.argv.slice(2));
  mkdirSync(BAKED_DIR, { recursive: true });

  for (const id of levels) {
    const sourceId = levelDataId(id);
    const jsonPath = join(DATA_DIR, `${sourceId}.json`);
    if (!existsSync(jsonPath)) {
      console.warn(`Skipping missing city file: ${jsonPath}`);
      continue;
    }
    const json = readFileSync(jsonPath, "utf8");
    const parsed = withFlatBridgesDemoted(JSON.parse(json) as CityData);
    const city = id !== SCHOOL_LEVEL_ID && isDistrict(id) ? districtVisualCity(parsed, id) : parsed;
    const hash = createHash("sha256").update(json).digest("base64url").slice(0, 22);
    removeStale(id, `${id}-${hash}-v${CITY_PACK_VERSION}-`);

    for (const quality of CITY_PACK_QUALITIES) {
      const baseName = cityPackFilename(id, hash, quality);
      const brPath = join(BAKED_DIR, `${baseName}.br`);
      const gzPath = join(BAKED_DIR, `${baseName}.gz`);
      if (!force && existsSync(brPath) && existsSync(gzPath)) {
        console.log(`skip  ${baseName}`);
        continue;
      }
      const t0 = performance.now();
      const raw = bakeCityPack(city, quality, hash);
      const br = brotliCompressSync(raw, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 7 },
      });
      const gz = gzipSync(raw, { level: 6 });
      writeFileSync(brPath, br);
      writeFileSync(gzPath, gz);
      const ms = (performance.now() - t0).toFixed(0);
      console.log(
        `baked ${baseName}  raw=${(raw.byteLength / 1e6).toFixed(2)}MB  br=${(br.byteLength / 1e6).toFixed(2)}MB  gz=${(gz.byteLength / 1e6).toFixed(2)}MB  (${ms}ms)`,
      );
    }
  }
}

main();
