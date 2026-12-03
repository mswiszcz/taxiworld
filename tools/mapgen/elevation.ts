import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import type { BBox } from "./cities.ts";
import type { LatLon } from "@taxiworld/shared";

export const ELEVATION_ZOOM = 15;
export const ELEVATION_ATTRIBUTION = [
  "Terrain: Mapzen Terrain Tiles on AWS",
  "United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved",
  "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers",
  "SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey",
  "Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration",
].join("; ");
const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const TILE_SIZE = 256;

export type ElevationSource = (point: LatLon) => number;

export interface TileCoord {
  x: number;
  y: number;
}

export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function decodeTerrariumPng(png: Buffer): Float32Array {
  const image = PNG.sync.read(png);
  if (image.width !== TILE_SIZE || image.height !== TILE_SIZE) {
    throw new Error(`Terrarium tile is ${image.width}×${image.height}, expected 256×256`);
  }
  const heights = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = decodeTerrarium(
      image.data[i * 4]!,
      image.data[i * 4 + 1]!,
      image.data[i * 4 + 2]!,
    );
  }
  return heights;
}

export function worldPixel({ lat, lon }: LatLon, zoom: number): [number, number] {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [
    ((lon + 180) / 360) * scale,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  ];
}

export function tilesCovering(bbox: BBox, zoom: number): TileCoord[] {
  const [minPx, minPy] = worldPixel({ lat: bbox.north, lon: bbox.west }, zoom);
  const [maxPx, maxPy] = worldPixel({ lat: bbox.south, lon: bbox.east }, zoom);
  const tiles: TileCoord[] = [];
  for (let y = Math.floor((minPy - 1) / TILE_SIZE); y <= Math.floor((maxPy + 1) / TILE_SIZE); y++) {
    for (
      let x = Math.floor((minPx - 1) / TILE_SIZE);
      x <= Math.floor((maxPx + 1) / TILE_SIZE);
      x++
    ) {
      tiles.push({ x, y });
    }
  }
  return tiles;
}

export function createElevationSource(
  tiles: Map<string, Float32Array>,
  zoom: number,
): ElevationSource {
  const pixel = (px: number, py: number): number => {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    const tile = tiles.get(`${tx}/${ty}`);
    if (!tile) throw new Error(`Elevation tile ${zoom}/${tx}/${ty} not loaded`);
    return tile[(py - ty * TILE_SIZE) * TILE_SIZE + (px - tx * TILE_SIZE)]!;
  };
  return (point) => {
    const [wx, wy] = worldPixel(point, zoom);
    const fx = wx - 0.5;
    const fy = wy - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const top = pixel(x0, y0) * (1 - tx) + pixel(x0 + 1, y0) * tx;
    const bottom = pixel(x0, y0 + 1) * (1 - tx) + pixel(x0 + 1, y0 + 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
}

async function fetchTile(zoom: number, { x, y }: TileCoord, cacheDir: string): Promise<Buffer> {
  const cacheFile = join(cacheDir, `terrarium-${zoom}-${x}-${y}.png`);
  try {
    return await readFile(cacheFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const url = `${TILE_URL}/${zoom}/${x}/${y}.png`;
  console.log(`Fetching ${url}`);
  const response = await fetch(url, { headers: { "User-Agent": "taxiworld-mapgen/0.1" } });
  if (!response.ok) throw new Error(`Terrain tile HTTP ${response.status}: ${url}`);
  const png = Buffer.from(await response.arrayBuffer());
  await mkdir(cacheDir, { recursive: true });
  await writeFile(cacheFile, png);
  return png;
}

export async function loadElevation(bbox: BBox, cacheDir: string): Promise<ElevationSource> {
  const tiles = new Map<string, Float32Array>();
  for (const tile of tilesCovering(bbox, ELEVATION_ZOOM)) {
    const png = await fetchTile(ELEVATION_ZOOM, tile, cacheDir);
    tiles.set(`${tile.x}/${tile.y}`, decodeTerrariumPng(png));
  }
  return createElevationSource(tiles, ELEVATION_ZOOM);
}
