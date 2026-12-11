import { describe, expect, it } from "vitest";
import type { Building, Prop, Road, Vec2 } from "./city.ts";
import { coinInReach, coinPresent, coinSites, fullMask } from "./coins.ts";
import { COINS } from "./constants.ts";
import { CollisionWorld } from "./physics.ts";

function road(kind: Road["kind"], points: Vec2[], bridge = false): Road {
  return { kind, width: 10, bridge, points };
}

const RAMP: Prop = { kind: "ramp", position: [0, 200], heading: 0, length: 8, width: 6, height: 2 };

function city(roads: Road[], props: Prop[] = [], buildings: Building[] = []) {
  const source = {
    bounds: { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 },
    buildings,
    areas: [],
    roads,
    props,
  };
  return { source, world: new CollisionWorld(source) };
}

function sitesOf(roads: Road[], props: Prop[] = [], buildings: Building[] = []) {
  const { source, world } = city(roads, props, buildings);
  return coinSites(source, world);
}

describe("coinSites", () => {
  it("is deterministic for the same city", () => {
    const roads = [
      road("major", [
        [-300, 0],
        [300, 0],
      ]),
      road("minor", [
        [0, -300],
        [0, -50],
      ]),
    ];
    expect(sitesOf(roads, [RAMP])).toEqual(sitesOf(roads, [RAMP]));
  });

  it("lays trails 6 m apart on centrelines", () => {
    const [site] = sitesOf([
      road("major", [
        [0, 0],
        [100, 0],
      ]),
    ]);
    const xs = site!.coins.map((coin) => coin.x);
    expect(site!.coins.length).toBeGreaterThanOrEqual(COINS.minTrail);
    expect(site!.coins.length).toBeLessThanOrEqual(COINS.maxTrail);
    expect(xs[1]! - xs[0]!).toBeCloseTo(COINS.spacing);
    expect(site!.coins.every((coin) => coin.y === 0 && coin.z === COINS.hoverHeight)).toBe(true);
  });

  it("splits long roads into several trails", () => {
    expect(
      sitesOf([
        road("major", [
          [-400, 0],
          [400, 0],
        ]),
      ]),
    ).toHaveLength(5);
  });

  it("skips roads too short for a trail", () => {
    expect(
      sitesOf([
        road("major", [
          [0, 0],
          [30, 0],
        ]),
      ]),
    ).toEqual([]);
  });

  it("ignores service and pedestrian roads", () => {
    const roads = [
      road("service", [
        [0, 0],
        [100, 0],
      ]),
      road("pedestrian", [
        [0, 50],
        [100, 50],
      ]),
    ];
    expect(sitesOf(roads)).toEqual([]);
  });

  it("keeps trails away from walls", () => {
    const wall: Building = {
      height: 10,
      base: 0,
      footprint: [
        [40, -0.5],
        [60, -0.5],
        [60, 0.5],
        [40, 0.5],
      ],
    };
    expect(
      sitesOf(
        [
          road("major", [
            [0, 0],
            [100, 0],
          ]),
        ],
        [],
        [wall],
      ),
    ).toEqual([]);
  });

  describe("with a blockade at the road end", () => {
    const blockade: Prop = { kind: "blockade", position: [245, 0], heading: Math.PI, width: 14 };
    const sites = sitesOf(
      [
        road("major", [
          [0, 0],
          [300, 0],
        ]),
      ],
      [blockade],
    );

    it("keeps coins 15 m clear of it", () => {
      for (const coin of sites.flatMap((site) => site.coins)) expect(coin.x).toBeLessThan(230);
    });

    it("still fills the open road", () => {
      expect(sites.length).toBeGreaterThan(0);
    });
  });

  it("keeps coins inside the perimeter", () => {
    const sites = sitesOf([
      road("major", [
        [-1000, 900],
        [1000, 998],
      ]),
    ]);
    for (const coin of sites.flatMap((site) => site.coins)) expect(coin.y).toBeLessThan(994);
  });

  it("hangs a ring of 8 coins past each ramp", () => {
    const [ring] = sitesOf([], [RAMP]);
    expect(ring!.kind).toBe("ramp");
    expect(ring!.coins).toHaveLength(COINS.ringCoins);
    expect(ring!.anchor[0]).toBeCloseTo(4 + COINS.rampRingAhead);
    const heights = ring!.coins.map((coin) => coin.z);
    expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(COINS.ringRadius * 2);
  });

  it("centers a ring directly above a street speed bump crest", () => {
    const bump: Prop = {
      kind: "ramp",
      style: "bump",
      position: [0, 200],
      heading: 0,
      length: 8,
      width: 7,
      height: 1.4,
    };
    const [ring] = sitesOf([], [bump]);
    expect(ring!.kind).toBe("ramp");
    expect(ring!.anchor).toEqual([0, 200]);
    const avgZ = ring!.coins.reduce((sum, c) => sum + c.z, 0) / ring!.coins.length;
    expect(avgZ).toBeCloseTo(1.4 + COINS.bridgeRingLift);
  });

  it("keeps an airborne ramp ring over a fountain or shallow pool", () => {
    const fountainWorld = new CollisionWorld({
      bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
      buildings: [],
      areas: [
        {
          kind: "water",
          polygon: [
            [4, -10],
            [20, -10],
            [20, 10],
            [4, 10],
          ],
        },
      ],
      roads: [],
    });
    const sites = coinSites(
      {
        bounds: fountainWorld.bounds,
        roads: [],
        props: [
          {
            kind: "ramp",
            style: "plaza",
            position: [0, 0],
            heading: 0,
            length: 8,
            width: 6,
            height: 2,
          },
        ],
      },
      fountainWorld,
    );
    expect(sites).toHaveLength(1);
    expect(sites[0]!.kind).toBe("ramp");
    expect(sites[0]!.anchor[0]).toBeCloseTo(4 + COINS.rampRingAhead);
  });

  it("puts a ring at the middle of a bridge", () => {
    const [ring] = sitesOf([
      road(
        "major",
        [
          [0, 0],
          [60, 0],
        ],
        true,
      ),
    ]);
    expect(ring!.kind).toBe("bridge");
    expect(ring!.anchor).toEqual([30, 0]);
  });

  it("keeps sites 40 m apart", () => {
    const sites = sitesOf([
      road("major", [
        [0, 0],
        [100, 0],
      ]),
      road("major", [
        [0, 10],
        [100, 10],
      ]),
    ]);
    expect(sites).toHaveLength(1);
  });

  it("numbers sites in order", () => {
    const sites = sitesOf(
      [
        road("major", [
          [-400, 0],
          [400, 0],
        ]),
      ],
      [RAMP],
    );
    expect(sites.map((site) => site.index)).toEqual(sites.map((_, i) => i));
  });

  it("supports manual trails/rings, merge exclusions, and manual-only mode", () => {
    const baseRoad = road("major", [
      [0, 0],
      [100, 0],
    ]);
    const { source, world } = city([baseRoad]);
    const autoOnly = coinSites(source, world);
    expect(autoOnly.length).toBeGreaterThan(0);

    const excluded = coinSites(
      {
        ...source,
        coinSpawns: {
          mode: "merge",
          manual: [
            {
              editorId: "c-ring",
              kind: "ramp",
              shape: "ring",
              position: [150, 50],
              heading: 0,
              count: 4,
              radius: 3,
              lift: 4,
            },
          ],
          exclude: [{ position: autoOnly[0]!.anchor, radius: 5 }],
        },
      },
      world,
    );
    expect(
      excluded.some((s) => s.anchor[0] === 150 && s.anchor[1] === 50 && s.coins.length === 4),
    ).toBe(true);
    expect(
      excluded.some(
        (s) =>
          Math.hypot(s.anchor[0] - autoOnly[0]!.anchor[0], s.anchor[1] - autoOnly[0]!.anchor[1]) <
          1,
      ),
    ).toBe(false);

    const manualOnly = coinSites(
      {
        ...source,
        coinSpawns: {
          mode: "manual",
          manual: [
            {
              editorId: "c-trail",
              kind: "major",
              shape: "trail",
              position: [200, 20],
              heading: 0,
              count: 3,
              spacing: 5,
            },
          ],
        },
      },
      world,
    );
    expect(manualOnly).toHaveLength(1);
    expect(manualOnly[0]!.coins.map((c) => c.x)).toEqual([195, 200, 205]);
  });
});

describe("coinInReach", () => {
  const coin = { x: 0, y: 0, z: COINS.hoverHeight };

  it("reaches coins within radius + 0.8 m", () => {
    expect(coinInReach({ x: 2.7, y: 0, z: 0 }, 2, coin)).toBe(true);
    expect(coinInReach({ x: 2.9, y: 0, z: 0 }, 2, coin)).toBe(false);
  });

  describe("when airborne", () => {
    it("collects within the vertical reach", () => {
      expect(coinInReach({ x: 0, y: 0, z: 1.8 }, 2, coin)).toBe(true);
    });

    it("flies over coins far below", () => {
      expect(coinInReach({ x: 0, y: 0, z: 2.5 }, 2, coin)).toBe(false);
    });
  });
});

describe("coin masks", () => {
  it("marks every coin of a site present", () => {
    const mask = fullMask({ coins: [coinOf(), coinOf(), coinOf()] });
    expect([0, 1, 2, 3].map((i) => coinPresent(mask, i))).toEqual([true, true, true, false]);
  });
});

function coinOf() {
  return { x: 0, y: 0, z: 0 };
}
