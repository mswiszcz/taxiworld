import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { convertCity } from "./convert.ts";
import { buildShortcut, type CityOverlay } from "./overlay.ts";
import {
  METRES_PER_DEGREE,
  buildConfig,
  buildNode,
  buildWay,
  square,
} from "./testing/factories.ts";

const level = ({ lat }: { lat: number }): number =>
  Math.abs(lat * METRES_PER_DEGREE + 80) < 20 ? 6 : 10;
const elements = [
  buildWay(1, { natural: "water" }, [
    [-300, -100],
    [300, -100],
    [300, -60],
    [-300, -60],
    [-300, -100],
  ]),
  buildWay(10, { highway: "primary", name: "High Street" }, [
    [-150, 0],
    [150, 0],
  ]),
  buildWay(11, { highway: "footway", bridge: "yes", width: "2.5" }, [
    [50, -130],
    [50, -30],
  ]),
  buildWay(12, { highway: "footway", bridge: "yes" }, [
    [-50, -130],
    [-50, -30],
  ]),
  buildWay(20, { building: "yes", height: "20" }, square(0, 60, 20)),
  buildWay(30, { highway: "service", tunnel: "building_passage" }, [
    [0, 30],
    [0, 90],
  ]),
  buildNode(40, { name: "Old Museum", tourism: "museum" }, [-100, 5]),
];
const overlay: CityOverlay = {
  bridges: [
    { osmWay: 11, width: 4, trim: [0, 20] },
    {
      name: "Pier Jump",
      line: [
        [-20, -130],
        [-20, -80],
      ],
      width: 5,
      cantilever: "end",
      cantileverHeight: 15,
    },
  ],
  roads: [
    {
      name: "Pier Approach",
      kind: "pedestrian",
      width: 8,
      line: [
        [-20, -150],
        [-20, -130],
      ],
    },
  ],
  passages: [{ osmWay: 30, width: 6 }],
  props: [
    { kind: "ramp", position: [100, 40], heading: 0, length: 6, width: 4, height: 1.4 },
    { kind: "bin", position: [-100, 3], heading: 0 },
  ],
  excludeRamps: [{ position: [9999, 9999], radius: 5 }],
  shortcuts: [
    {
      id: "river-dash",
      name: "River Dash",
      path: [
        [50, -140],
        [50, -90],
        [50, -30],
      ],
      gateWidth: 8,
      checkpoints: [1],
    },
    {
      id: "high-slalom",
      name: "High Slalom",
      path: [
        [-140, 0],
        [140, 0],
      ],
      gateWidth: 8,
      checkpoints: [],
      noSmash: true,
    },
    {
      id: "pier-leap",
      name: "Pier Leap",
      path: [
        [-20, -140],
        [-20, -85],
        [-20, -30],
      ],
      gateWidth: 7,
      checkpoints: [1],
      oneWay: true,
      jump: true,
    },
  ],
};
const plain = convertCity(elements, buildConfig(200), level).city;
const { city, warnings } = convertCity(elements, buildConfig(200), level, [], undefined, overlay);
const insideBuilding = ([x, y]: Vec2): boolean =>
  city.buildings.some((building) => pointInPolygon(x, y, building.footprint));
const smashablesOnHighStreet = (props: typeof city.props) =>
  props.filter((prop) => prop.kind === "bin" && Math.abs(prop.position[1]) < 10);

describe("convertCity with an overlay", () => {
  it("admits the footbridge as an open deck and emits synthetic cantilevered bridges", () => {
    expect(city.roads.filter((road) => road.kind === "pedestrian")).toEqual([
      {
        kind: "pedestrian",
        width: 4,
        bridge: true,
        parapets: false,
        points: [
          [50, -130],
          [50, -50],
        ],
      },
      {
        kind: "pedestrian",
        width: 5,
        bridge: true,
        parapets: false,
        cantilever: "end",
        cantileverHeight: 15,
        name: "Pier Jump",
        points: [
          [-20, -130],
          [-20, -80],
        ],
      },
      {
        kind: "pedestrian",
        width: 8,
        bridge: false,
        name: "Pier Approach",
        points: [
          [-20, -150],
          [-20, -130],
        ],
      },
    ]);
  });

  it("drops generated ramps matching excludeRamps", () => {
    const plainRamp = plain.props.find((p) => p.kind === "ramp");
    if (!plainRamp) return;
    const filtered = convertCity(elements, buildConfig(200), level, [], undefined, {
      ...overlay,
      excludeRamps: [{ position: plainRamp.position, radius: 2 }],
    }).city;
    expect(
      filtered.props.some(
        (p) =>
          p.kind === "ramp" &&
          Math.hypot(p.position[0] - plainRamp.position[0], p.position[1] - plainRamp.position[1]) <
            2,
      ),
    ).toBe(false);
  });

  it("cuts the passage through the building", () => {
    expect(
      (
        [
          [0, 35],
          [0, 60],
          [0, 85],
        ] as Vec2[]
      ).some(insideBuilding),
    ).toBe(false);
    expect(insideBuilding([-15, 60])).toBe(true);
    expect(insideBuilding([15, 60])).toBe(true);
  });

  it("appends the authored ramp", () => {
    expect(city.props).toContainEqual(overlay.props[0]);
  });

  describe("when a prop crowds a landmark", () => {
    it("drops it with a warning", () => {
      expect(city.props).not.toContainEqual(overlay.props[1]);
      expect(warnings).toContain("Overlay bin at -100,3 crowds a landmark or spawn; dropped");
    });
  });

  it("gates the shortcut ends and checkpoints", () => {
    expect(city.shortcuts![0]).toEqual({
      id: "river-dash",
      name: "River Dash",
      path: overlay.shortcuts[0]!.path,
      gates: [
        { left: [46, -140], right: [54, -140] },
        { left: [46, -90], right: [54, -90] },
        { left: [46, -30], right: [54, -30] },
      ],
      maxSeconds: 11,
    });
  });

  it("preserves oneWay and jump on built shortcuts", () => {
    expect(city.shortcuts![2]!.oneWay).toBe(true);
    expect(city.shortcuts![2]!.jump).toBe(true);
  });

  describe("with a no-smash shortcut", () => {
    it("clears smashables off its path", () => {
      expect(smashablesOnHighStreet(plain.props)).not.toEqual([]);
      expect(smashablesOnHighStreet(city.props)).toEqual([]);
      expect(city.shortcuts![1]!.noSmash).toBe(true);
    });
  });

  describe("without an overlay", () => {
    it("leaves footways and buildings alone", () => {
      expect(plain.roads.some((road) => road.kind === "pedestrian")).toBe(false);
      expect(plain.buildings.some((building) => pointInPolygon(0, 60, building.footprint))).toBe(
        true,
      );
      expect(plain.shortcuts).toBeUndefined();
    });
  });
});

describe("buildShortcut", () => {
  const dash = overlay.shortcuts[0]!;

  it.each([0, 2, 5])("rejects checkpoint %d", (checkpoint) => {
    expect(() => buildShortcut({ ...dash, checkpoints: [checkpoint] })).toThrow(
      `Shortcut "river-dash" checkpoint ${checkpoint} is not an inner path index (1 to 1)`,
    );
  });
});
