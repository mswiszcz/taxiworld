import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyCityEdits, cityEditsSchema, decodeHeights, type CityData } from "@taxiworld/shared";
import { CITIES } from "./cities.ts";
import { convertCity } from "./convert.ts";
import { renderDebugSvg } from "./debugSvg.ts";
import { loadElevation } from "./elevation.ts";
import type { CityOverlay } from "./overlay.ts";
import { LONDON_OVERLAY } from "./overlays/london.ts";
import { buildAdvertisingQuery, buildQuery, fetchOverpass } from "./overpass.ts";
import { MAX_FILE_BYTES, auditRoads, validateCity } from "./validate.ts";

const OVERLAYS: Partial<Record<string, CityOverlay>> = {
  london: LONDON_OVERLAY,
};

const args = process.argv.slice(2);
const debugSvg = args.includes("--debug-svg");
const skipEdits = args.includes("--no-edits");
const cityId = args.find((a) => !a.startsWith("-"));
const config = cityId ? CITIES[cityId] : undefined;
if (!config) {
  console.error(
    `Usage: npm run mapgen -- <city> [--debug-svg] [--no-edits]  (known: ${Object.keys(CITIES).join(", ")})`,
  );
  process.exit(1);
}

const cacheDir = process.env.MAPGEN_CACHE_DIR ?? join(import.meta.dirname, ".cache");
const outDir = join(import.meta.dirname, "../../shared/data");
const outFile = join(outDir, `${config.id}.json`);
const previous = await readFile(outFile, "utf8").then(
  (json) => JSON.parse(json) as CityData,
  (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  },
);
const elements = await fetchOverpass(buildQuery(config.bbox), cacheDir);
const advertising = await fetchOverpass(buildAdvertisingQuery(config.bbox), cacheDir);
const elevationSource = await loadElevation(config.bbox, cacheDir);
const { city, warnings, elevation, overlaps } = convertCity(
  elements,
  config,
  elevationSource,
  advertising,
  previous,
  OVERLAYS[config.id],
);
const json = JSON.stringify(city);
let peak = 0;
for (const height of decodeHeights(city.terrain.heights)) peak = Math.max(peak, height);
const bytes = Buffer.byteLength(json);

for (const warning of warnings) console.warn(`warning: ${warning}`);
console.log(
  [
    `roads: ${city.roads.length}`,
    `buildings: ${city.buildings.length}`,
    `areas: ${city.areas.length} (water ${city.areas.filter((a) => a.kind === "water").length})`,
    `landmarks: ${city.landmarks.length}`,
    `spawn points: ${city.spawnPoints.length}`,
    `elevation: ${elevation.rawMin.toFixed(1)}–${elevation.rawMax.toFixed(1)} m raw, ×${config.verticalScale} → 0–${peak.toFixed(1)} m (${city.terrain.cols}×${city.terrain.rows} @ ${city.terrain.cellSize} m)`,
    `building overlaps resolved: ${overlaps.pairs} pairs, ${overlaps.area.toFixed(0)} m²; party walls on ${city.buildings.filter((b) => b.party).length} buildings`,
    `perimeter: ${city.perimeter.length} hoarding lines, ${city.perimeter.reduce((sum, line) => sum + line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0), 0).toFixed(0)} m, closure ribbons: ${city.closureRibbons?.length ?? 0}`,
    `props: ${(["ramp", "stall", "bin", "bollard", "cone", "barrier", "blockade"] as const).map((kind) => `${kind} ${city.props.filter((p) => p.kind === kind).length}`).join(", ")}`,
    `ad slots: ${(["billboard", "post", "wall"] as const).map((kind) => `${kind} ${city.adSlots.filter((s) => s.kind === kind).length}`).join(", ")} (${advertising.length} OSM advertising nodes)`,
    `shortcuts: ${city.shortcuts?.length ?? 0}`,
    `bus stops: ${city.busStops?.length ?? 0}, signals: ${city.signals?.length ?? 0}`,
    `road audit: ${JSON.stringify(auditRoads(city))}`,
    `size: ${(bytes / 1024 / 1024).toFixed(2)} MB`,
  ].join("\n"),
);

if (debugSvg) {
  await mkdir(cacheDir, { recursive: true });
  const svgFile = join(cacheDir, `${config.id}-debug.svg`);
  await writeFile(svgFile, renderDebugSvg(city, OVERLAYS[config.id]?.debugMarkers));
  console.log(`Wrote ${svgFile}`);
}

const errors = validateCity(city, config.expectWater);
if (bytes > MAX_FILE_BYTES) errors.push(`Output is ${bytes} bytes, limit ${MAX_FILE_BYTES}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  console.error(`Validation failed; ${config.id}.json not written`);
  process.exit(1);
}

const editsFile = join(outDir, `${config.id}.edits.json`);
const rawEdits = skipEdits
  ? undefined
  : await readFile(editsFile, "utf8").then(
      (text) => cityEditsSchema.parse(JSON.parse(text)),
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      },
    );
const finalCity = rawEdits ? applyCityEdits(city, rawEdits) : city;
const finalJson = rawEdits ? JSON.stringify(finalCity) : json;
if (rawEdits) {
  const finalBytes = Buffer.byteLength(finalJson);
  if (finalBytes > MAX_FILE_BYTES) {
    console.error(`error: Edited output is ${finalBytes} bytes, limit ${MAX_FILE_BYTES}`);
    process.exit(1);
  }
  console.log(
    `applied ${editsFile}: +${rawEdits.addProps.length} props, -${rawEdits.excludeProps.length} props, +${rawEdits.addBridges.length} bridges, -${rawEdits.excludeBridges.length} bridges`,
  );
}

await mkdir(outDir, { recursive: true });
await writeFile(outFile, finalJson);
console.log(`Wrote ${outFile}`);
