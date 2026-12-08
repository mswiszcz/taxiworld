import { describe, expect, it } from "vitest";
import {
  pointInPolygon,
  type BlockadeProp,
  type CityEvent,
  type CityEventKind,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import { CrowdSpots } from "./crowd.ts";
import { offsetLine } from "./cityMath.ts";
import {
  PLACARD_CYCLE,
  ShutZones,
  collapseSite,
  protestCap,
  protestCrowd,
  roadworksPatch,
  streetBand,
} from "./eventLayout.ts";
import { scatterStreetLife } from "./scatter.ts";

const STRAIGHT: Vec2[] = [
  [0, 0],
  [24, 0],
];
const BENT: Vec2[] = [
  [0, 0],
  [12, 0],
  [26, 5],
];

function end(position: Vec2, heading: number, width: number): BlockadeProp {
  return { kind: "blockade", position, heading, width };
}

function event(kind: CityEventKind, path: Vec2[] = STRAIGHT, roadWidth = 8): CityEvent {
  const seal = roadWidth + 1;
  return {
    kind,
    street: null,
    path,
    roadWidth,
    ends: [end(path[0]!, 0, seal), end(path.at(-1)!, 0, seal)],
    obstacles: [],
  };
}

function stretchPolygon(path: readonly Vec2[], half: number): Vec2[] {
  return [...offsetLine(path, half), ...offsetLine(path, -half).reverse()];
}

function bandPolygon(event: CityEvent): Vec2[] {
  const { offset, half } = streetBand(event);
  return stretchPolygon(offsetLine(event.path, offset), half);
}

function inside(subject: CityEvent, [x, y]: Vec2): boolean {
  return pointInPolygon(x, y, stretchPolygon(subject.path, subject.roadWidth / 2));
}

describe("streetBand", () => {
  describe("with the seal at the kerbs", () => {
    it("is the carriageway", () => {
      expect(streetBand(event("protest"))).toEqual({ offset: 0, half: 4 });
    });
  });

  describe("with wide pavements inside the seal", () => {
    it("reaches past the road width but keeps off the walls", () => {
      const wide = { ...event("protest"), ends: [end([0, 3], 0, 30), end([24, 3], 0, 28)] };
      expect(streetBand(wide as CityEvent)).toEqual({ offset: 3, half: 10.5 });
    });
  });

  describe("with a one-way carriageway of a wider street", () => {
    const street: CityEvent = {
      ...event("protest", STRAIGHT, 7),
      ends: [end([0, 4], 0, 22), end([24, 4], 0, 22)],
    };

    it("centres the crowd on the sealed street", () => {
      const crowd = protestCrowd(street, 40);
      const mean = crowd.reduce((sum, { position: [, y] }) => sum + y, 0) / crowd.length;
      expect(mean).toBeGreaterThan(3);
      expect(mean).toBeLessThan(5);
      for (const { position } of crowd) {
        expect(pointInPolygon(...position, bandPolygon(street))).toBe(true);
      }
    });

    it("centres the hole on the sealed street", () => {
      const { centre } = collapseSite({ ...street, kind: "collapse" });
      expect(centre[1]).toBeCloseTo(4);
    });
  });
});

describe("protestCrowd", () => {
  const protest = event("protest");

  it("is deterministic", () => {
    expect(protestCrowd(protest, 40)).toEqual(protestCrowd(event("protest"), 40));
  });

  it("differs between streets", () => {
    const elsewhere = event("protest", [
      [100, 50],
      [124, 50],
    ]);
    const offset = protestCrowd(elsewhere, 40).map(({ position: [x, y] }) => [x - 100, y - 50]);
    expect(offset).not.toEqual(protestCrowd(protest, 40).map(({ position }) => position));
  });

  it("stands one person per 3 m²", () => {
    const wide = event("protest", STRAIGHT, 6);
    expect(protestCrowd(wide, 1000)).toHaveLength(Math.floor((21.6 * 5.2) / 3));
  });

  it("respects the cap", () => {
    expect(protestCrowd(protest, 16)).toHaveLength(16);
  });

  for (const [name, path] of [
    ["straight", STRAIGHT],
    ["bent", BENT],
  ] as const) {
    describe(`with a ${name} street`, () => {
      const subject = event("protest", path);

      it("keeps everyone inside the stretch", () => {
        const crowd = protestCrowd(subject, 40);
        expect(crowd.length).toBeGreaterThan(20);
        for (const figure of crowd) expect(inside(subject, figure.position)).toBe(true);
      });
    });
  }

  it("gives two of every seven a placard", () => {
    const crowd = protestCrowd(protest, 40);
    const placards = crowd.filter((figure) => figure.placard !== undefined).length;
    expect(placards).toBe(
      Array.from({ length: crowd.length }, (_, i) => i % PLACARD_CYCLE).filter(
        (slot) => slot === 0 || slot === 4,
      ).length,
    );
    expect(placards / crowd.length).toBeGreaterThanOrEqual(0.25);
    expect(placards / crowd.length).toBeLessThanOrEqual(1 / 3);
  });

  it("faces the nearer end", () => {
    for (const { position, yaw } of protestCrowd(protest, 40)) {
      const facing = Math.cos(yaw);
      expect(Math.sign(facing)).toBe(position[0] < 12 ? -1 : 1);
    }
  });
});

describe("protestCap", () => {
  const caps = { perProtest: 10, perCity: 12 };
  const two = [event("protest"), event("collapse"), event("protest")];

  describe("with no protest", () => {
    it("allows the per-protest cap", () => {
      expect(protestCap([event("collapse")], caps)).toBe(10);
    });
  });

  describe("with one protest", () => {
    it("allows the per-protest cap", () => {
      expect(protestCap([event("protest")], caps)).toBe(10);
    });
  });

  describe("with two protests", () => {
    it("shares the city budget between them", () => {
      expect(protestCap(two, caps)).toBe(6);
    });
  });

  describe("with more protests than the city budget", () => {
    it("allows none", () => {
      const thirteen = Array.from({ length: 13 }, () => event("protest"));
      expect(protestCap(thirteen, caps)).toBe(0);
    });
  });
});

describe("collapseSite", () => {
  const collapse = event("collapse", BENT, 10);
  const site = collapseSite(collapse);

  it("is deterministic", () => {
    expect(collapseSite(event("collapse", BENT, 10))).toEqual(site);
  });

  it("drops 8 to 15 chunks of rubble", () => {
    expect(site.rubble.length).toBeGreaterThanOrEqual(8);
    expect(site.rubble.length).toBeLessThanOrEqual(15);
  });

  it("keeps the hole, rim and rubble inside the stretch", () => {
    for (const point of [...site.floor, ...site.hole, ...site.rim, site.centre]) {
      expect(inside(collapse, point)).toBe(true);
    }
    for (const chunk of site.rubble) expect(inside(collapse, chunk.position)).toBe(true);
    for (const slab of site.slabs) expect(inside(collapse, slab.position)).toBe(true);
  });

  it("spans most of the road width", () => {
    const straight = collapseSite(event("collapse", STRAIGHT, 10));
    const ys = straight.hole.map(([, y]) => y);
    const span = Math.max(...ys) - Math.min(...ys);
    expect(span).toBeGreaterThan(0.5 * 10);
    expect(span).toBeLessThanOrEqual(0.8 * 10);
  });

  it("sits in the middle third", () => {
    const straight = collapseSite(event("collapse", STRAIGHT, 10));
    for (const [x] of straight.hole) {
      expect(x).toBeGreaterThanOrEqual(8 - 1e-9);
      expect(x).toBeLessThanOrEqual(16 + 1e-9);
    }
  });
});

describe("roadworksPatch", () => {
  const coned = (side: 1 | -1): CityEvent => ({
    ...event("roadworks", [
      [0, 0],
      [40, 0],
    ]),
    obstacles: [10, 20, 30].map((x) => ({
      kind: "barrier",
      position: [x, 0.4 * side],
      heading: 0,
    })),
  });

  it("is deterministic", () => {
    expect(roadworksPatch(coned(1))).toEqual(roadworksPatch(coned(1)));
  });

  for (const side of [1, -1] as const) {
    describe(`with cones on the ${side > 0 ? "left" : "right"}`, () => {
      const subject = coned(side);
      const patch = roadworksPatch(subject)!;

      it("covers the closed half inside the stretch", () => {
        for (const point of [...patch.inner, ...patch.outer]) {
          expect(inside(subject, point)).toBe(true);
          expect(Math.sign(point[1])).toBe(side);
          expect(Math.abs(point[1])).toBeGreaterThan(0.4);
        }
      });
    });
  }

  describe("with a stretch too short for a patch", () => {
    it("draws none", () => {
      expect(
        roadworksPatch(
          event("roadworks", [
            [0, 0],
            [12, 0],
          ]),
        ),
      ).toBeUndefined();
    });
  });
});

describe("ShutZones", () => {
  const zones = new ShutZones([
    { ...event("protest", BENT), ends: [end(BENT[0]!, 0, 16), end(BENT[2]!, 0, 16)] },
    event("roadworks", [
      [200, 0],
      [240, 0],
    ]),
  ]);

  it("covers the stretch wall to wall", () => {
    expect(zones.contains(6, 7.5)).toBe(true);
    expect(zones.contains(6, -7.5)).toBe(true);
  });

  it("covers 2 m beyond each end", () => {
    expect(zones.contains(-1.8, 0)).toBe(true);
    expect(zones.contains(-2.5, 0)).toBe(false);
  });

  it("widens by the asked radius", () => {
    expect(zones.contains(6, 8.5)).toBe(false);
    expect(zones.contains(6, 8.5, 1)).toBe(true);
  });

  it("ignores roadworks", () => {
    expect(zones.contains(220, 0)).toBe(false);
  });
});

describe("street furniture near a shut stretch", () => {
  const street: Road = {
    kind: "major",
    width: 12,
    bridge: false,
    points: [
      [0, 0],
      [400, 0],
    ],
  };
  const shut: CityEvent = {
    ...event("protest", [
      [180, 0],
      [208, 0],
    ]),
    roadWidth: 12,
    ends: [end([180, 0], 0, 24), end([208, 0], 0, 24)],
  };
  const zones = new ShutZones([shut]);
  const free = (x: number, y: number, radius = 0) => !zones.contains(x, y, radius);
  const sealed = (x: number, y: number) => x >= 178 && x <= 210 && Math.abs(y) <= 12;

  describe("when scattering props", () => {
    const items = scatterStreetLife(
      { roads: [street], areas: [], buildings: [], props: [], landmarks: [], spawnPoints: [] },
      { isFree: free },
    );

    it("places none inside", () => {
      expect(items.length).toBeGreaterThan(0);
      for (const { position } of items) {
        expect(sealed(position[0], position[1])).toBe(false);
      }
    });

    it("still places some just outside", () => {
      expect(items.some(({ position: [x] }) => (x > 210 && x < 240) || (x > 150 && x < 178))).toBe(
        true,
      );
    });
  });

  describe("when roadworks stand on the street", () => {
    const cones: Vec2[] = [
      [120, 7.5],
      [140, -7.5],
      [160, 7.5],
    ];
    const items = scatterStreetLife(
      {
        roads: [street],
        areas: [],
        buildings: [],
        props: cones.map((position) => ({ kind: "cone", position, heading: 0 })),
        landmarks: [],
        spawnPoints: [],
      },
      { isFree: () => true },
    );

    it("keeps props off the obstacles", () => {
      for (const { position } of items) {
        for (const cone of cones) {
          expect(Math.hypot(position[0] - cone[0], position[1] - cone[1])).toBeGreaterThan(1.5);
        }
      }
    });
  });

  describe("when sampling pedestrians", () => {
    const spots = new CrowdSpots(
      [street],
      { isFree: free, isObstructed: () => false, onAsphalt: () => false, heightAt: () => 0 },
      {
        density: 4,
        spacing: 3,
      },
    ).near(194, 0, 60, 2000);

    it("puts nobody inside", () => {
      for (const spot of spots) expect(sealed(spot.x, spot.y)).toBe(false);
    });

    it("still puts people just outside", () => {
      expect(spots.some(({ x }) => x > 210 && x < 225)).toBe(true);
    });
  });
});
