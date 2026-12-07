import { Box3, Group, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modelNode } from "./library.ts";
import { FIXTURE_WHEELS, fixtureTrafficCar } from "./testTraffic.ts";
import { trafficGeometry, trafficLook, trafficWheelGeometry, trafficWheelSet } from "./traffic.ts";

vi.mock(import("./library.ts"), async (original) => ({
  ...(await original()),
  modelNode: vi.fn(),
}));

const looks = Array.from({ length: 900 }, (_, id) => trafficLook(id));

describe("trafficLook", () => {
  it("is stable for a car", () => {
    expect(trafficLook(17)).toEqual(trafficLook(17));
  });

  it("keeps buses rare", () => {
    const buses = looks.filter((look) => look.variant === "bus").length;
    expect(buses / looks.length).toBeLessThan(0.15);
  });

  it("mixes body styles and colours", () => {
    expect(new Set(looks.map((look) => look.variant)).size).toBe(7);
    expect(new Set(looks.map((look) => look.color)).size).toBeGreaterThanOrEqual(5);
  });

  it("paints black cabs black", () => {
    const cabs = looks.filter((look) => look.variant === "blackcab");
    expect(new Set(cabs.map((look) => look.color))).toEqual(new Set(["#1b1b1f"]));
  });
});

describe("trafficWheelSet", () => {
  const { radius, width, front, rear, halfTrack } = FIXTURE_WHEELS;

  afterEach(() => {
    vi.mocked(modelNode).mockReset();
  });

  describe("with four wheel nodes", () => {
    const corner = (x: number, z: number, front: boolean, right: boolean) => ({
      x: expect.closeTo(x),
      y: expect.closeTo(radius),
      z: expect.closeTo(z),
      radius: expect.closeTo(radius),
      width: expect.closeTo(width),
      front,
      right,
    });

    it("reads each wheel from its node", () => {
      vi.mocked(modelNode).mockImplementation((_, name) => fixtureTrafficCar(name));
      expect(trafficWheelSet("van").spots).toEqual([
        corner(front, -halfTrack, true, false),
        corner(front, halfTrack, true, true),
        corner(rear, -halfTrack, false, false),
        corner(rear, halfTrack, false, true),
      ]);
    });

    it("measures the wheelbase", () => {
      vi.mocked(modelNode).mockImplementation((_, name) => fixtureTrafficCar(name));
      const set = trafficWheelSet("van");
      expect(set.wheelbase).toBeCloseTo(front - rear);
      expect(set.radius).toBeCloseTo(radius);
    });
  });

  describe("without wheel nodes", () => {
    it("has no wheels to draw", () => {
      vi.mocked(modelNode).mockReturnValue(new Group());
      expect(trafficWheelSet("van").spots).toEqual([]);
    });
  });

  describe("without a model", () => {
    it("has no wheels to draw", () => {
      expect(trafficWheelSet("van").spots).toEqual([]);
    });
  });

  describe("with each model file loaded alone", () => {
    const only = (file: string) =>
      vi
        .mocked(modelNode)
        .mockImplementation((from, name) => (from === file ? fixtureTrafficCar(name) : undefined));

    it("finds a pack car in traffic_pack", () => {
      only("traffic_pack");
      expect(trafficWheelSet("sedan").spots).toHaveLength(4);
      expect(trafficWheelSet("blackcab").spots).toEqual([]);
    });

    it("finds the black cab in traffic", () => {
      only("traffic");
      expect(trafficWheelSet("blackcab").spots).toHaveLength(4);
      expect(trafficWheelSet("sedan").spots).toEqual([]);
    });
  });
});

describe("trafficWheelGeometry", () => {
  afterEach(() => {
    vi.mocked(modelNode).mockReset();
  });

  it("is one unit wheel at the origin", () => {
    vi.mocked(modelNode).mockImplementation((_, name) => fixtureTrafficCar(name));
    const geometry = trafficWheelGeometry("traffic_pack");
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new Box3();
    const size = box
      .getSize(new Vector3())
      .toArray()
      .map((value) => +value.toFixed(3));
    expect(size).toEqual([2, 2, 1]);
    expect(box.getCenter(new Vector3()).length()).toBeCloseTo(0);
  });

  it("leaves every vertex unmarked", () => {
    vi.mocked(modelNode).mockImplementation((_, name) => fixtureTrafficCar(name));
    const marks = Array.from(trafficWheelGeometry("traffic").getAttribute("wheel").array);
    expect(marks.length).toBeGreaterThan(0);
    expect(new Set(marks)).toEqual(new Set([0]));
  });

  it("matches the body's four marked wheels in count", () => {
    vi.mocked(modelNode).mockImplementation((_, name) => fixtureTrafficCar(name));
    const marked = Array.from(trafficGeometry("sedan").getAttribute("wheel").array).filter(
      (mark) => mark === 1,
    ).length;
    expect(marked).toBe(4 * trafficWheelGeometry("traffic_pack").getAttribute("position").count);
  });
});
