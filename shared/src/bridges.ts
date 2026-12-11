import type { CityData, Road } from "./city.ts";
import { bridgeSpans, type BridgeSpan, type HeightAt } from "./physics.ts";
import { TerrainSampler } from "./terrain.ts";

export const BRIDGE_MIN_DIP = 1.5;

export function demoteFlatBridges(roads: readonly Road[], heightAt: HeightAt): Road[] {
  const spans = bridgeSpans(
    roads.filter((road) => road.bridge),
    heightAt,
    roads.filter((road) => !road.bridge && road.kind !== "pedestrian"),
  );
  const spansNothing = (road: Road): boolean => {
    const own = spans.filter((span) => span.roads.includes(road));
    return own.length > 0 && own.every((span) => deepestDip(span, heightAt) <= BRIDGE_MIN_DIP);
  };
  return roads.map((road) =>
    road.bridge && !road.cantilever && !road.editorId && spansNothing(road)
      ? { ...road, bridge: false }
      : road,
  );
}

export function withFlatBridgesDemoted(city: CityData): CityData {
  const terrain = TerrainSampler.fromCity(city.terrain);
  return { ...city, roads: demoteFlatBridges(city.roads, (x, y) => terrain.heightAt(x, y)) };
}

function deepestDip({ stations }: BridgeSpan, heightAt: HeightAt): number {
  const first = stations[0]!.height;
  const last = stations.at(-1)!.height;
  return Math.max(
    ...stations.map(({ left, right }, k) => {
      const bank = first + ((last - first) * k) / Math.max(1, stations.length - 1);
      const ground = Math.min(
        heightAt(...left),
        heightAt(...right),
        heightAt((left[0] + right[0]) / 2, (left[1] + right[1]) / 2),
      );
      return bank - ground;
    }),
  );
}
