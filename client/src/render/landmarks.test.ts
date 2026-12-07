import { describe, expect, it } from "vitest";
import type { Area, Building, CityData, Vec2 } from "@taxiworld/shared";
import {
  fountainSpots,
  landmarkModelNames,
  planLandmarks,
  riverFront,
  roofline,
  type LandmarkSpec,
} from "./landmarks.ts";

const origin = { lat: 51.5, lon: -0.1 };
const METRE_LAT = 1 / 111_195.08;

function square(cx: number, cy: number, half: number): Vec2[] {
  return [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
  ];
}

const at = (y: number) => ({ lat: origin.lat + y * METRE_LAT, lon: origin.lon });

function city(
  buildings: Building[],
  ids = ["tower"],
): Pick<CityData, "origin" | "landmarks" | "buildings"> {
  return {
    origin,
    landmarks: ids.map((id) => ({ id, name: id, position: [0, 0] as Vec2 })),
    buildings,
  };
}

const flat = () => 5;

describe("planLandmarks", () => {
  const tower: Building = { height: 30, base: 2, footprint: square(0, 100, 5) };
  const spec: LandmarkSpec = {
    landmark: "tower",
    model: "elizabeth_tower",
    at: at(102),
    heading: "footprint",
    hide: true,
    centre: true,
  };

  describe("when the city has the landmark", () => {
    const plan = planLandmarks(city([tower]), [spec], flat);

    it("hides the anchor footprint", () => {
      expect([...plan.hidden]).toEqual([0]);
    });

    it("centres the model on the footprint", () => {
      expect(plan.models[0]!.position).toEqual([0, 100]);
    });

    it("stands the model on the base", () => {
      expect(plan.models[0]!.base).toBe(2);
    });

    it("aligns heading to the longest edge", () => {
      expect(plan.models[0]!.heading).toBeCloseTo(0);
    });
  });

  describe("without the landmark id or its building", () => {
    it("places nothing", () => {
      const plan = planLandmarks(city([], ["other"]), [spec], flat);
      expect(plan.models).toEqual([]);
    });
  });

  describe("with the building but not the landmark id", () => {
    const annexe: LandmarkSpec = { landmark: "tower", model: "palace_spire", at: at(300) };
    const plan = planLandmarks(city([tower], ["other"]), [spec, annexe], flat);

    it("still dresses the building", () => {
      expect([...plan.hidden]).toEqual([0]);
    });

    it("places the landmark's other models too", () => {
      expect(plan.models.map((placement) => placement.model)).toEqual([
        "elizabeth_tower",
        "palace_spire",
      ]);
    });
  });

  describe("without an anchor footprint", () => {
    it("stands on the ground", () => {
      const plan = planLandmarks(city([]), [{ ...spec, heading: 90 }], flat);
      expect(plan.models[0]!.base).toBe(5);
      expect(plan.models[0]!.heading).toBeCloseTo(Math.PI / 2);
    });
  });

  describe("with a restyle", () => {
    const restyle: LandmarkSpec = {
      landmark: "tower",
      at: at(100),
      restyle: { facade: "gothic", height: 20, pinnacles: true },
    };
    const roof: LandmarkSpec = { landmark: "tower", model: "spire", at: at(100), onRoof: true };
    const low: Building = { ...tower, height: 10 };
    const plan = planLandmarks(city([low]), [roof, restyle], flat);

    it("measures height from the street", () => {
      expect(plan.restyled.get(0)?.height).toBe(23);
    });

    it("puts roof models on the new roof", () => {
      expect(plan.models[0]!.base).toBe(25);
    });

    it("never lowers a taller building", () => {
      const tall = planLandmarks(city([tower]), [restyle], flat);
      expect(tall.restyled.get(0)?.height).toBe(30);
    });
  });

  describe("with a capped restyle", () => {
    const capped = (height: number): LandmarkSpec => ({
      landmark: "tower",
      at: at(100),
      restyle: { facade: "gothic", height, cap: true },
    });

    it("lowers a taller building", () => {
      const plan = planLandmarks(city([tower]), [capped(20)], flat);
      expect(plan.restyled.get(0)?.height).toBe(23);
    });

    it("keeps a minimum height", () => {
      const plan = planLandmarks(city([tower]), [capped(-10)], flat);
      expect(plan.restyled.get(0)?.height).toBe(6);
    });
  });

  describe("with an estate", () => {
    const estate: LandmarkSpec = {
      landmark: "tower",
      at: at(100),
      restyle: { facade: "gothic", height: 20 },
      estate: [
        at(80),
        { ...at(80), lon: origin.lon + 0.001 },
        { ...at(130), lon: origin.lon + 0.001 },
        at(130),
      ],
    };
    const wing: Building = { height: 12, base: 2, footprint: square(30, 110, 5) };
    const shed: Building = { height: 4, base: 2, footprint: square(30, 90, 3) };
    const outside: Building = { height: 12, base: 2, footprint: square(30, 200, 5) };
    const plan = planLandmarks(city([tower, wing, shed, outside]), [estate], flat);

    it("restyles buildings inside it", () => {
      expect(plan.restyled.get(1)?.facade).toBe("gothic");
    });

    it("carries turrets to every member", () => {
      const turreted = { ...estate, restyle: { ...estate.restyle!, turrets: true } };
      const withTurrets = planLandmarks(city([tower, wing]), [turreted], flat);
      expect(withTurrets.restyled.get(1)?.turrets).toBe(true);
    });

    it("skips low and outside buildings", () => {
      expect(plan.restyled.has(2)).toBe(false);
      expect(plan.restyled.has(3)).toBe(false);
    });
  });

  describe("with overlapping footprints", () => {
    it("hides every footprint at the anchor", () => {
      const pier: Building = { height: 10, base: 0, footprint: square(0, 100, 20) };
      const plan = planLandmarks(city([pier, tower]), [spec], flat);
      expect([...plan.hidden].sort()).toEqual([0, 1]);
      expect(plan.models[0]!.position).toEqual([0, 100]);
    });
  });

  describe("with a cutout", () => {
    it("emits world-oriented cutout regions", () => {
      const porticoSpec: LandmarkSpec = {
        landmark: "tower",
        model: "gallery_portico",
        at: at(100),
        heading: 90,
        cutout: { min: [-8, -20], max: [3, 20] },
      };
      const plan = planLandmarks(city([tower]), [porticoSpec], flat);
      expect(plan.cutouts).toHaveLength(1);
      expect(plan.cutouts[0]!.fx).toBeCloseTo(0);
      expect(plan.cutouts[0]!.fy).toBeCloseTo(1);
      expect(plan.cutouts[0]!.min).toEqual([-8, -20]);
    });
  });
});

describe("fountainSpots", () => {
  const plaza: Area = { kind: "plaza", polygon: square(0, 0, 60) };

  it("finds small pools inside plazas", () => {
    const pool: Area = { kind: "water", polygon: square(10, 10, 7) };
    const spots = fountainSpots([plaza, pool]);
    expect(spots).toHaveLength(1);
    expect(spots[0]!.position[0]).toBeCloseTo(10);
  });

  describe("without a plaza around", () => {
    it("skips the pool", () => {
      expect(fountainSpots([{ kind: "water", polygon: square(200, 0, 7) }])).toEqual([]);
    });
  });

  describe("with a large water body", () => {
    it("skips it", () => {
      expect(fountainSpots([plaza, { kind: "water", polygon: square(0, 0, 50) }])).toEqual([]);
    });
  });
});

describe("roofline", () => {
  it("spaces points along the perimeter", () => {
    const points = roofline(square(0, 0, 10), 10);
    expect(points).toHaveLength(8);
  });
});

describe("riverFront", () => {
  const river = (west: number): Vec2[] => [
    [west, -500],
    [west + 100, -500],
    [west + 100, 500],
    [west, 500],
  ];
  const block = (east: number, length: number): Vec2[] => [
    [east - 20, -length / 2],
    [east, -length / 2],
    [east, length / 2],
    [east - 20, length / 2],
  ];

  describe("with one edge facing the river", () => {
    const points = riverFront(block(0, 70), river(30), 35);

    it("places points only on that edge", () => {
      expect(points.every(([x]) => x === 0)).toBe(true);
    });

    it("spaces them at the given spacing", () => {
      expect(points.map(([, y]) => y)).toEqual([-35, 0, 35]);
    });
  });

  describe("when the river is far away", () => {
    it("places none", () => {
      expect(riverFront(block(0, 70), river(80), 35)).toEqual([]);
    });
  });

  describe("without a river", () => {
    it("places none", () => {
      expect(riverFront(block(0, 70), [], 35)).toEqual([]);
    });
  });

  describe("with spacing longer than the edge", () => {
    it("places one point at its middle", () => {
      expect(riverFront(block(0, 20), river(30), 35)).toEqual([[0, 0]]);
    });
  });

  describe("with buttress teeth on the river edge", () => {
    const teeth = Array.from({ length: 14 }, (_, k): Vec2[] => {
      const y = -35 + k * 5;
      return [
        [0, y + 4],
        [0.8, y + 4],
        [0.8, y + 5],
        [0, y + 5],
      ];
    });
    const jagged: Vec2[] = [[-20, -35], [0, -35], ...teeth.flat(), [-20, 35]];
    const points = riverFront(jagged, river(30), 35);

    it("spaces points along the whole front", () => {
      expect(points).toHaveLength(3);
      expect(points.every(([x]) => x >= 0 && x <= 0.8)).toBe(true);
    });
  });

  describe("with a short river edge", () => {
    it("places none", () => {
      expect(riverFront(block(0, 5), river(30), 35)).toEqual([]);
    });
  });

  describe("with a clockwise footprint", () => {
    it("still finds the river edge", () => {
      const points = riverFront(block(0, 20).reverse(), river(30), 35);
      expect(points).toEqual([[0, 0]]);
    });
  });
});

describe("landmarkModelNames", () => {
  it("lists each model once", () => {
    const specs: LandmarkSpec[] = [
      { landmark: "a", at: origin, model: "x" },
      { landmark: "b", at: origin, model: "x" },
      { landmark: "c", at: origin },
    ];
    expect(landmarkModelNames(specs)).toEqual(["x"]);
  });
});
