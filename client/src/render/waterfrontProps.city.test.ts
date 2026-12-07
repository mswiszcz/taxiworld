import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  CollisionWorld,
  shoreChains,
  throughRiver,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import { RoadIndex } from "./buildings/envelope.ts";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT, type CitySurface } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { ShutZones } from "./eventLayout.ts";
import { LONDON_LANDMARKS, planLandmarks } from "./landmarks.ts";
import { pointInsideRing } from "./river.ts";
import { standOff } from "./scatter.ts";
import { placeStreetLife } from "./streetPlacement.ts";
import type { ParapetRun } from "./waterfrontGeometry.ts";
import { waterfrontProps, type WaterfrontProp } from "./waterfrontProps.ts";

const PIER_LIMIT = 900;
const PROFILES = ["desktop", "phone", "low"] as const;
const MAPS = ["london", "london-westminster", "london-covent-garden"] as const;
type Profile = (typeof PROFILES)[number];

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

function streetLamps(
  city: CityData,
  surface: CitySurface,
  world: CollisionWorld,
  geometry: ReturnType<typeof buildCityGeometry>,
  density: number,
): Vec2[] {
  const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
  return placeStreetLife(city, plan, world, new ShutZones([]), geometry, density, true)
    .filter(({ kind }) => kind === "lamp_post")
    .map(({ position }) => position);
}

function loadWaterfront(id: (typeof MAPS)[number]) {
  const { city, surface } = loadScene(id);
  const world = new CollisionWorld(city);
  const river = throughRiver(city.areas, city.bounds)!;
  const geometry = buildCityGeometry(city, { ...surface, waterfront: world.waterfront });
  const { parapetRuns } = geometry;
  const ends = shoreChains(parapetRuns).flatMap((chain) => [chain[0]!.a, chain.at(-1)!.b]);
  const roads = new RoadIndex(city.roads);
  const ground = { height: 0, gx: 0, gy: 0 };
  const groundAt = (x: number, y: number) =>
    world.waterfront?.sample(x, y, ground) ? ground.height : surface.surfaceHeight(x, y);
  const lampsBy = new Map<Profile, Vec2[]>();
  const lampsFor = (profile: Profile) => {
    if (!lampsBy.has(profile)) {
      lampsBy.set(
        profile,
        streetLamps(city, surface, world, geometry, CITY_QUALITY[profile].density),
      );
    }
    return lampsBy.get(profile)!;
  };
  const layout = (profile: Profile, piers = CITY_QUALITY[profile].piers) =>
    waterfrontProps(parapetRuns, {
      lampSpacing: 18,
      density: CITY_QUALITY[profile].density,
      piers,
      waterLevel: city.terrain.waterLevel + WATER_LIFT,
      seed: 6,
      river: river.polygon,
      groundAt,
      blocked: (x, y) => roads.near(x, y, standOff("lamp_post")) || world.insideBuilding(x, y),
      streetLamps: lampsFor(profile),
    });
  return { river, ends, parapetRuns, world, layout };
}

const scenes = new Map<string, ReturnType<typeof loadWaterfront>>();
function waterfront(id: (typeof MAPS)[number]) {
  if (!scenes.has(id)) scenes.set(id, loadWaterfront(id));
  return scenes.get(id)!;
}

const ofKind = (props: readonly WaterfrontProp[], kind: WaterfrontProp["kind"]) =>
  props.filter((prop) => prop.kind === kind);

function shoreSide(runs: readonly ParapetRun[], [x, y]: Vec2): number {
  let best = { distance: Infinity, side: 0 };
  for (const { a, b, nx, ny } of runs) {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey)));
    const distance = Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t);
    if (distance < best.distance) {
      best = { distance, side: (x - a[0]) * nx + (y - a[1]) * ny };
    }
  }
  return best.side;
}

const reach = ({ position, heading }: WaterfrontProp, out: number): Vec2 => [
  position[0] + Math.cos(heading) * out,
  position[1] + Math.sin(heading) * out,
];

describe("river lamp posts", () => {
  for (const id of MAPS) {
    describe(`with ${id}`, () => {
      const { river, ends, parapetRuns, world, layout } = waterfront(id);

      for (const profile of PROFILES) {
        describe(`with the ${profile} profile`, () => {
          const { lamps } = layout(profile, 0);

          it("places lamp posts", () => {
            expect(lamps.length).toBeGreaterThan(0);
            expect(new Set(lamps.map(({ kind }) => kind))).toEqual(new Set(["lamp_post"]));
          });

          it("stands them on the land side", () => {
            for (const { position } of lamps) {
              expect(shoreSide(parapetRuns, position)).toBeGreaterThan(0.5);
              expect(pointInsideRing(river.polygon, position[0], position[1])).toBe(false);
            }
          });

          it("keeps them out of buildings", () => {
            for (const { position } of lamps) {
              expect(world.insideBuilding(position[0], position[1])).toBe(false);
            }
          });

          it("keeps them out of bridge mouths", () => {
            for (const { position } of lamps) {
              for (const end of ends) {
                expect(Math.hypot(position[0] - end[0], position[1] - end[1])).toBeGreaterThan(2);
              }
            }
          });
        });
      }
    });
  }
});

describe("piers and moored boats", async () => {
  const triangles = {
    pier: await modelTriangles("pier"),
    boat_sail: await modelTriangles("boat_sail"),
  };
  const added = (props: readonly WaterfrontProp[]) =>
    props.reduce((sum, { kind }) => sum + triangles[kind], 0);

  for (const id of MAPS) {
    describe(`with ${id}`, () => {
      const { river, layout } = waterfront(id);

      for (const profile of PROFILES) {
        describe(`with the ${profile} profile`, () => {
          const props = layout(profile).standing;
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
            for (const boat of boats) {
              for (const out of [-3, 0, 3]) expect(inRiver(reach(boat, out))).toBe(true);
            }
          });

          if (profile === "desktop") {
            it("moors at least one boat", () => {
              expect(boats.length).toBeGreaterThan(0);
            });
          }

          it("stays within the pier triangle limit", () => {
            expect(added(props)).toBeLessThanOrEqual(PIER_LIMIT);
          });
        });
      }
    });
  }
});
