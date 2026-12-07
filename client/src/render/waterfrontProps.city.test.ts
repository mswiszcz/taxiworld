import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CollisionWorld, shoreChains, throughRiver } from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { pointInsideRing } from "./river.ts";
import { waterfrontProps, type WaterfrontProp } from "./waterfrontProps.ts";

const LIMITS = { desktop: 15_000, phone: 9_000, low: 3_000 } as const;

async function triangles(model: WaterfrontProp["kind"]): Promise<number> {
  const bytes = readFileSync(new URL(`../../public/models/${model}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  let count = 0;
  gltf.scene.traverse((object) => {
    if (object instanceof Mesh) count += object.geometry.index!.count / 3;
  });
  return count;
}

describe("london waterfront props", async () => {
  const { city, surface } = loadScene("london");
  const world = new CollisionWorld(city);
  const river = throughRiver(city.areas, city.bounds)!;
  const { parapetRuns } = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
  const ends = shoreChains(parapetRuns).flatMap((chain) => [chain[0]!.a, chain.at(-1)!.b]);
  const waterLevel = surface.waterLevel(river.polygon) + WATER_LIFT;
  const cost = {
    embankment_lamp: await triangles("embankment_lamp"),
    pier: await triangles("pier"),
  };

  for (const profile of ["desktop", "phone", "low"] as const) {
    describe(`with the ${profile} profile`, () => {
      const props = waterfrontProps(parapetRuns, {
        lampSpacing: 18,
        density: CITY_QUALITY[profile].density,
        waterLevel,
        seed: 1,
      });

      it("stands every prop over the river", () => {
        expect(props.length).toBeGreaterThan(0);
        for (const { position } of props) {
          expect(pointInsideRing(river.polygon, position[0], position[1])).toBe(true);
        }
      });

      it("keeps lamps out of bridge mouths", () => {
        for (const { kind, position } of props) {
          if (kind !== "embankment_lamp") continue;
          for (const end of ends) {
            expect(Math.hypot(position[0] - end[0], position[1] - end[1])).toBeGreaterThan(2);
          }
        }
      });

      it("stays within the triangle limit", () => {
        const total = props.reduce((sum, { kind }) => sum + cost[kind], 0);
        expect(total).toBeLessThanOrEqual(LIMITS[profile]);
      });
    });
  }
});
