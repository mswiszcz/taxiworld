import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CollisionWorld, shoreChains, throughRiver } from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { pointInsideRing } from "./river.ts";
import { waterfrontProps } from "./waterfrontProps.ts";

const LIMITS = { desktop: 15_000, phone: 9_000, low: 3_000 } as const;

async function lampTriangles(): Promise<number> {
  const bytes = readFileSync(new URL("../../public/models/embankment_lamp.glb", import.meta.url));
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

describe("london embankment lamps", async () => {
  const { city, surface } = loadScene("london");
  const world = new CollisionWorld(city);
  const river = throughRiver(city.areas, city.bounds)!;
  const { parapetRuns } = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
  const ends = shoreChains(parapetRuns).flatMap((chain) => [chain[0]!.a, chain.at(-1)!.b]);
  const lamp = await lampTriangles();

  for (const profile of ["desktop", "phone", "low"] as const) {
    describe(`with the ${profile} profile`, () => {
      const props = waterfrontProps(parapetRuns, {
        lampSpacing: 18,
        density: CITY_QUALITY[profile].density,
      });

      it("stands every lamp over the river", () => {
        expect(props.length).toBeGreaterThan(0);
        for (const { position } of props) {
          expect(pointInsideRing(river.polygon, position[0], position[1])).toBe(true);
        }
      });

      it("keeps lamps out of bridge mouths", () => {
        for (const { position } of props) {
          for (const end of ends) {
            expect(Math.hypot(position[0] - end[0], position[1] - end[1])).toBeGreaterThan(2);
          }
        }
      });

      it("stays within the triangle limit", () => {
        expect(props.length * lamp).toBeLessThanOrEqual(LIMITS[profile]);
      });
    });
  }
});
