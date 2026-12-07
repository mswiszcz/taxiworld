import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CollisionWorld, shoreChains, throughRiver, type Vec2 } from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { pointInsideRing } from "./river.ts";
import { waterfrontProps, type WaterfrontProp } from "./waterfrontProps.ts";

const LIMITS = { desktop: 15_000, phone: 9_000, low: 3_000 } as const;
const PIER_LIMIT = 900;
const PROFILES = ["desktop", "phone", "low"] as const;

async function modelTriangles(name: string): Promise<number> {
  const bytes = readFileSync(new URL(`../../public/models/${name}.glb`, import.meta.url));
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

function waterfront(id: "london" | "london-westminster" | "london-covent-garden") {
  const { city, surface } = loadScene(id);
  const world = new CollisionWorld(city);
  const river = throughRiver(city.areas, city.bounds)!;
  const { parapetRuns } = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
  const ends = shoreChains(parapetRuns).flatMap((chain) => [chain[0]!.a, chain.at(-1)!.b]);
  const props = (profile: (typeof PROFILES)[number], piers = CITY_QUALITY[profile].piers) =>
    waterfrontProps(parapetRuns, {
      lampSpacing: 18,
      density: CITY_QUALITY[profile].density,
      piers,
      waterLevel: city.terrain.waterLevel + WATER_LIFT,
      seed: 6,
    });
  return { river, ends, props };
}

const ofKind = (props: readonly WaterfrontProp[], kind: WaterfrontProp["kind"]) =>
  props.filter((prop) => prop.kind === kind);

const reach = ({ position, heading }: WaterfrontProp, out: number): Vec2 => [
  position[0] + Math.cos(heading) * out,
  position[1] + Math.sin(heading) * out,
];

describe("london embankment lamps", async () => {
  const { river, ends, props: lampsFor } = waterfront("london");
  const lamp = await modelTriangles("embankment_lamp");

  for (const profile of PROFILES) {
    describe(`with the ${profile} profile`, () => {
      const props = ofKind(lampsFor(profile, 0), "embankment_lamp");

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

describe("piers and moored boats", async () => {
  const triangles = {
    embankment_lamp: await modelTriangles("embankment_lamp"),
    pier: await modelTriangles("pier"),
    boat_sail: await modelTriangles("boat_sail"),
  };
  const added = (props: readonly WaterfrontProp[], plain: readonly WaterfrontProp[]) =>
    props.reduce((sum, { kind }) => sum + triangles[kind], 0) -
    plain.reduce((sum, { kind }) => sum + triangles[kind], 0);

  for (const id of ["london", "london-westminster", "london-covent-garden"] as const) {
    describe(`with ${id}`, () => {
      const { river, ends, props: propsFor } = waterfront(id);

      for (const profile of PROFILES) {
        describe(`with the ${profile} profile`, () => {
          const props = propsFor(profile);
          const piers = ofKind(props, "pier");
          const boats = ofKind(props, "boat_sail");
          const inRiver = ([x, y]: Vec2) => pointInsideRing(river.polygon, x, y);

          it("places the wanted piers", () => {
            expect(piers).toHaveLength(CITY_QUALITY[profile].piers);
          });

          it("stands piers over the river", () => {
            for (const pier of piers) {
              expect(inRiver(pier.position)).toBe(true);
              expect(inRiver(reach(pier, 8))).toBe(true);
            }
          });

          it("moors every boat in the river", () => {
            expect(boats.length).toBeGreaterThan(0);
            expect(boats.every(({ position }) => inRiver(position))).toBe(true);
          });

          it("keeps piers out of bridge mouths", () => {
            for (const { position } of piers) {
              for (const end of ends) {
                expect(Math.hypot(position[0] - end[0], position[1] - end[1])).toBeGreaterThan(20);
              }
            }
          });

          it("stays within the pier triangle limit", () => {
            expect(added(props, propsFor(profile, 0))).toBeLessThanOrEqual(PIER_LIMIT);
          });
        });
      }
    });
  }
});
