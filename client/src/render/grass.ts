import { BufferAttribute, BufferGeometry, Color } from "three";
import { pointInPolygon, type Area } from "@taxiworld/shared";
import { hash2, signedArea } from "./cityMath.ts";

const MIN_CELL = 3.2;
const MAX_TUFTS = 9_000;

export function grassGeometry(
  areas: readonly Area[],
  heightAt: (x: number, y: number) => number,
  isClear: (x: number, y: number) => boolean,
): BufferGeometry | undefined {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const sways: number[] = [];
  const visited = new Set<string>();
  const dark = new Color(0x4e8a36);
  const light = new Color(0x92c84a);
  const tip = new Color();
  const base = new Color();
  const parks = areas.filter(({ kind }) => kind === "park");
  const parkArea = parks.reduce((sum, { polygon }) => sum + Math.abs(signedArea(polygon)), 0);
  const cell = Math.max(MIN_CELL, Math.sqrt(parkArea / MAX_TUFTS) * 1.05);
  for (const { polygon } of parks) {
    const xs = polygon.map(([x]) => x);
    const ys = polygon.map(([, y]) => y);
    const [minCol, maxCol] = [Math.min(...xs), Math.max(...xs)].map((x) => Math.floor(x / cell));
    const [minRow, maxRow] = [Math.min(...ys), Math.max(...ys)].map((y) => Math.floor(y / cell));
    for (let row = minRow!; row <= maxRow!; row++) {
      for (let col = minCol!; col <= maxCol!; col++) {
        const x = (col + 0.15 + hash2(col, row, 0) * 0.7) * cell;
        const y = (row + 0.15 + hash2(col, row, 1) * 0.7) * cell;
        const key = `${col},${row}`;
        if (visited.has(key) || !pointInPolygon(x, y, polygon) || !isClear(x, y)) continue;
        visited.add(key);
        const z = heightAt(x, y);
        const height = 0.14 + 0.19 * hash2(x, y, 2);
        const angle = hash2(x, y, 3) * Math.PI * 2;
        const width = 0.13;
        const dx = Math.cos(angle) * width;
        const dy = Math.sin(angle) * width;
        tip.copy(dark).lerp(light, hash2(x, y, 4));
        base.copy(tip).multiplyScalar(0.7);
        for (const [px, py] of [
          [dx, dy],
          [-dy, dx],
        ] as const) {
          positions.push(
            x - px,
            z,
            -(y - py),
            x + px,
            z,
            -(y + py),
            x + px / 2,
            z + height,
            -(y + py / 2),
          );
          normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
          colors.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
          sways.push(0, 0, 1);
        }
        if (visited.size >= MAX_TUFTS) break;
      }
      if (visited.size >= MAX_TUFTS) break;
    }
    if (visited.size >= MAX_TUFTS) break;
  }
  if (positions.length === 0) return undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("sway", new BufferAttribute(new Float32Array(sways), 1));
  geometry.computeBoundingSphere();
  return geometry;
}
