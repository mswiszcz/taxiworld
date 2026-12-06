import {
  defaultPersona,
  encodeHeights,
  encodePersona,
  type AdSlot,
  type BlockadeProp,
  type CityData,
  type CityEvent,
  type CityEventKind,
  type Prop,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import type { CabProfile } from "../game/cab.ts";
import { tierColor } from "../game/customers.ts";
import { createCityRuntime, type CityRuntime, type Simulation } from "../game/simulation.ts";

const SQUARE = 400;

export const TEST_DAY = "2026-12-06";
export const TEST_YESTERDAY = "2026-12-05";

function road(kind: Road["kind"], points: Vec2[]): Road {
  return { kind, width: 10, bridge: false, points };
}

export const STOP_SPACING = 30;
export const STOP_ROAD_Y = -300;

export function buildTestCity(props: Prop[] = [], adSlots: AdSlot[] = []): CityData {
  const stops: Vec2[] = [];
  for (let x = -390; x <= 390; x += STOP_SPACING) stops.push([x, STOP_ROAD_Y]);
  return {
    id: "london",
    name: "Test Town",
    attribution: "synthetic",
    origin: { lat: 51.5, lon: -0.12 },
    bounds: { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 },
    roads: [
      road("major", [
        [-SQUARE, -SQUARE],
        [0, -SQUARE],
        [SQUARE, -SQUARE],
      ]),
      road("major", [
        [SQUARE, -SQUARE],
        [SQUARE, STOP_ROAD_Y],
        [SQUARE, SQUARE],
      ]),
      road("minor", [
        [-SQUARE, SQUARE],
        [SQUARE, SQUARE],
      ]),
      road("minor", [
        [-SQUARE, SQUARE],
        [-SQUARE, STOP_ROAD_Y],
        [-SQUARE, -SQUARE],
      ]),
      road("minor", [
        [-200, -250],
        [-200, 0],
        [-100, 100],
      ]),
      road("service", [
        [-SQUARE, STOP_ROAD_Y],
        [0, STOP_ROAD_Y],
        [SQUARE, STOP_ROAD_Y],
      ]),
      road("service", [
        [0, STOP_ROAD_Y],
        [0, SQUARE],
      ]),
      road("pedestrian", [
        [600, 600],
        [700, 700],
      ]),
    ],
    buildings: [],
    areas: [
      {
        kind: "water",
        polygon: [
          [100, 100],
          [200, 100],
          [200, 200],
          [100, 200],
        ],
      },
    ],
    landmarks: [
      { id: "tower", name: "The Tower", position: [0, SQUARE - 50] },
      { id: "kiosk", name: "Corner Kiosk", position: [0, STOP_ROAD_Y + 60] },
    ],
    spawnPoints: stops,
    terrain: {
      cellSize: 2000,
      cols: 2,
      rows: 2,
      minX: -1000,
      minY: -1000,
      waterLevel: 0,
      heights: encodeHeights([0, 0, 0, 0]),
    },
    props,
    perimeter: [],
    adSlots,
  };
}

export const SOUTH_ROAD_Y = -SQUARE;

export function stretchEvent(kind: CityEventKind, from: Vec2, to: Vec2, roadWidth = 10): CityEvent {
  const heading = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const end = (position: Vec2): BlockadeProp => ({
    kind: "blockade",
    position,
    heading,
    width: roadWidth + 2,
  });
  const aside = roadWidth / 4;
  const middle: Vec2 = [
    (from[0] + to[0]) / 2 - Math.sin(heading) * aside,
    (from[1] + to[1]) / 2 + Math.cos(heading) * aside,
  ];
  return {
    kind,
    street: null,
    path: [from, to],
    roadWidth,
    ends: [end(from), end(to)],
    obstacles: kind === "roadworks" ? [{ kind: "cone", position: middle, heading }] : [],
  };
}

export function buildTestRuntime(
  hotspots: readonly string[] = [],
  props: Prop[] = [],
  adSlots: AdSlot[] = [],
): CityRuntime {
  return { ...createCityRuntime("london", buildTestCity(props, adSlots)), hotspots };
}

export const TEST_PERSONA = encodePersona(defaultPersona("male"));

export function profileFor(id: string, overrides: Partial<CabProfile> = {}): CabProfile {
  return {
    id,
    name: id.toUpperCase(),
    car: "cabbie",
    persona: TEST_PERSONA,
    guest: false,
    bot: false,
    platform: "web",
    body: "hackney",
    loadout: { tuning: {}, cosmetics: {} },
    passport: null,
    ...overrides,
  };
}

export function seededRandom(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function regularCustomers(sim: Simulation): void {
  for (const customer of sim.customers.all) {
    Object.assign(customer, {
      passenger: "regular",
      later: [],
      color: tierColor(customer.distance),
    });
  }
}
