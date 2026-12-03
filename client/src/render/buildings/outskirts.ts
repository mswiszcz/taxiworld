import type { Vec2 } from "@taxiworld/shared";
import { facadeStyle, type FacadeStyle } from "../facades.ts";
import type { Block } from "../skyline.ts";

export function blockFrame(
  { rect: { minX, minY, maxX, maxY }, height }: Block,
  groundAt: (x: number, y: number) => number,
): { ring: Vec2[]; ground: number; style: FacadeStyle } {
  const ground = Math.min(
    groundAt(minX, minY),
    groundAt(maxX, minY),
    groundAt(minX, maxY),
    groundAt(maxX, maxY),
  );
  const ring: Vec2[] = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  return { ring, ground, style: facadeStyle({ height, base: ground, footprint: ring }) };
}
