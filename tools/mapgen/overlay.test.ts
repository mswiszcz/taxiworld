import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { convertCity } from "./convert.ts";
import { NO_OVERLAY, buildShortcut, type CityOverlay } from "./overlay.ts";
import { buildConfig, buildNode, buildWay, square } from "./testing/factories.ts";

const level = (): number => 10;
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
  bridges: [{ osmWay: 11, width: 4, trim: [0, 20] }],
  passages: [{ osmWay: 30, width: 6 }],
  archways: [],
  props: [
    { kind: "ramp", position: [100, 40], heading: 0, length: 6, width: 4, height: 1.4 },
    { kind: "bin", position: [-100, 3], heading: 0 },
  ],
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
  ],
};
const plain = convertCity(elements, buildConfig(200), level).city;
const { city, warnings } = convertCity(elements, buildConfig(200), level, [], undefined, overlay);
const insideBuilding = ([x, y]: Vec2): boolean =>
  city.buildings.some((building) => pointInPolygon(x, y, building.footprint));
const smashablesOnHighStreet = (props: typeof city.props) =>
  props.filter((prop) => prop.kind === "bin" && Math.abs(prop.position[1]) < 10);

describe("convertCity with an overlay", () => {
  it("admits the footbridge as an open deck", () => {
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
    ]);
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

  describe("with a no-smash shortcut", () => {
    it("clears smashables off its path", () => {
      expect(smashablesOnHighStreet(plain.props)).not.toEqual([]);
      expect(smashablesOnHighStreet(city.props)).toEqual([]);
      expect(city.shortcuts![1]!.noSmash).toBe(true);
    });
  });

  describe("with an archway", () => {
    const arched = [
      buildWay(10, { highway: "primary", name: "Arch Road" }, [
        [-150, 0],
        [-20, 0],
      ]),
      buildWay(11, { highway: "primary", name: "Arch Road", tunnel: "building_passage" }, [
        [-20, 0],
        [20, 0],
      ]),
      buildWay(12, { highway: "primary", name: "Arch Road" }, [
        [20, 0],
        [150, 0],
      ]),
      buildWay(20, { building: "yes", height: "20" }, square(0, 0, 20)),
    ];
    const convert = (archways: number[]) =>
      convertCity(arched, buildConfig(200), level, [], undefined, { ...NO_OVERLAY, archways }).city;
    const blocked = (target: typeof city): boolean =>
      target.buildings.some((building) => pointInPolygon(0, 0, building.footprint));
    const reaches = (target: typeof city, x: number): boolean =>
      target.roads.some((road) => road.points.some((point) => point[0] === x));

    it("drives the road through the building", () => {
      const open = convert([11]);
      expect(open.roads.flatMap((road) => road.points.map((point) => point[0]))).toEqual(
        expect.arrayContaining([-150, 150]),
      );
      expect(open.roads).toHaveLength(1);
      expect(blocked(open)).toBe(false);
      expect(open.buildings.some((b) => pointInPolygon(0, 15, b.footprint))).toBe(true);
      expect(open.buildings.some((b) => pointInPolygon(0, -15, b.footprint))).toBe(true);
    });

    describe("when the way is not listed", () => {
      it("leaves the gap and the wall", () => {
        const closed = convert([]);
        expect(closed.roads).toHaveLength(2);
        expect(reaches(closed, 150)).toBe(true);
        expect(blocked(closed)).toBe(true);
      });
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
