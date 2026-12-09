import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { BBox } from "./cities.ts";
import type { OsmElement } from "./osm.ts";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 4;

const SELECTORS = [
  'way["highway"]',
  'wr["building"]',
  'nwr["leisure"~"^(park|garden)$"]',
  'nwr["landuse"="grass"]',
  'nwr["place"="square"]',
  'nwr["natural"="water"]',
  'nwr["waterway"="riverbank"]',
  'nwr["tourism"~"^(attraction|museum|gallery)$"]',
  'nwr["amenity"~"^(theatre|cinema)$"]',
  'nwr["railway"="station"]',
  'nwr["historic"]',
  'node["highway"="bus_stop"]',
  'nwr["public_transport"="platform"]["bus"="yes"]',
  'node["highway"="crossing"]',
  'node["highway"="traffic_signals"]',
];

const boxOf = ({ south, west, north, east }: BBox): string => `(${south},${west},${north},${east})`;

export function buildQuery(bbox: BBox): string {
  const box = boxOf(bbox);
  return `[out:json][timeout:180];(${SELECTORS.map((s) => `${s}${box};`).join("")});out body geom;`;
}

export function buildAdvertisingQuery(bbox: BBox): string {
  return `[out:json][timeout:180];(node["advertising"]${boxOf(bbox)};);out body;`;
}

interface OverpassResponse {
  elements?: OsmElement[];
  remark?: string;
}

function parseResponse(text: string): OsmElement[] {
  const body = JSON.parse(text) as OverpassResponse;
  if (body.remark) throw new Error(`Overpass reported: ${body.remark}`);
  if (!Array.isArray(body.elements)) throw new Error("Overpass response has no elements array");
  return body.elements;
}

async function download(query: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    console.log(`Querying ${OVERPASS_URL} (attempt ${attempt}) ...`);
    const response = await fetch(OVERPASS_URL, {
      method: "POST",
      headers: { "User-Agent": "taxiworld-mapgen/0.1", Accept: "application/json" },
      body: new URLSearchParams({ data: query }),
    });
    const text = await response.text();
    if (response.ok) return text;
    const busy = RETRYABLE_STATUSES.has(response.status) && attempt < MAX_ATTEMPTS;
    if (!busy) throw new Error(`Overpass HTTP ${response.status}: ${text.slice(0, 500)}`);
    console.log(`Overpass busy (HTTP ${response.status}); retrying in ${attempt * 15} s`);
    await sleep(attempt * 15_000);
  }
}

export async function fetchOverpass(query: string, cacheDir: string): Promise<OsmElement[]> {
  const key = createHash("sha256").update(query).digest("hex").slice(0, 16);
  const cacheFile = join(cacheDir, `${key}.json`);
  try {
    const cached = await readFile(cacheFile, "utf8");
    console.log(`Using cached Overpass response ${cacheFile}`);
    return parseResponse(cached);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const text = await download(query);
  const elements = parseResponse(text);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(cacheFile, text);
  return elements;
}
