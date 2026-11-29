import { describe, expect, it } from "vitest";
import type { Area, Building, CityData, Vec2 } from "@taxiworld/shared";
import {
  fountainSpots,
  landmarkModelNames,
  planLandmarks,
  projectLatLon,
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

describe("projectLatLon", () => {
  it("maps the origin to zero", () => {
    expect(projectLatLon(origin, origin)).toEqual([0, 0]);
  });

  it("maps north to positive y", () => {
    expect(projectLatLon(origin, at(100))[1]).toBeCloseTo(100, 3);
  });
});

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

  describe("without the landmark id", () => {
    it("places nothing", () => {
      const plan = planLandmarks(city([tower], ["other"]), [spec], flat);
      expect(plan.models).toEqual([]);
      expect(plan.hidden.size).toBe(0);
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

  describe("with a body", () => {
    it("adds a counter-clockwise block behind", () => {
      const body: LandmarkSpec = {
        landmark: "tower",
        model: "church",
        at: at(0),
        heading: 0,
        body: { length: 20, width: 10, height: 12, facade: "civic" },
      };
      const [extra] = planLandmarks(city([]), [body], flat).extras;
      const xs = extra!.building.footprint.map((p) => p[0]);
      expect(Math.max(...xs)).toBeCloseTo(-6);
      expect(Math.min(...xs)).toBeCloseTo(-26);
      expect(extra!.building.height).toBe(12);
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
