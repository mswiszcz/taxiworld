import { describe, expect, it } from "vitest";
import { cityFrame, followFrame, toFramePoint, type MapFrame } from "./minimapMode.ts";
import { FLAG_GLYPH, insideDisc, pinFlag, routeOnMap } from "./minimapRoute.ts";

const cab: [number, number] = [100, 200];
const frame: MapFrame = {
  centre: cab,
  facing: [0, 1],
  tilt: 0,
  depth: Infinity,
  metresPerPixel: 2,
  width: 200,
  height: 200,
};

describe("insideDisc", () => {
  it("keeps points inside the rim", () => {
    expect(insideDisc(frame, [185, 100], 10)).toBe(true);
  });

  it("drops points past the rim", () => {
    expect(insideDisc(frame, [195, 100], 10)).toBe(false);
  });
});

describe("routeOnMap", () => {
  describe("with the goal on the map", () => {
    it("runs from the cab to the goal", () => {
      const route = routeOnMap(frame, cab, [[100, 260]], 10);
      expect(route.points).toEqual([
        [100, 100],
        [100, 70],
      ]);
      expect(route).toMatchObject({ flag: [100, 70] });
    });

    it("passes through waypoints", () => {
      const route = routeOnMap(
        frame,
        cab,
        [
          [140, 200],
          [140, 240],
        ],
        10,
      );
      expect(route.points).toEqual([
        [100, 100],
        [120, 100],
        [120, 80],
      ]);
    });
  });

  describe("with the goal off the map", () => {
    it("stops the line at the rim", () => {
      const route = routeOnMap(frame, cab, [[100, 600]], 10);
      expect(route.flag[0]).toBeCloseTo(100);
      expect(route.flag[1]).toBeCloseTo(10);
    });

    it("cuts a waypoint leg at the rim", () => {
      const route = routeOnMap(
        frame,
        cab,
        [
          [100, 200 + 400],
          [500, 600],
        ],
        10,
      );
      expect(route.points).toHaveLength(2);
    });
  });

  describe("without a rim margin", () => {
    const city = cityFrame({ minX: 0, minY: 0, maxX: 1000, maxY: 500 }, 540, 290, 20);
    const route = routeOnMap(
      city,
      [100, 100],
      [
        [900, 100],
        [900, 400],
      ],
    );

    it("starts at the cab's point", () => {
      expect(route.points[0]).toEqual([70, 220]);
    });

    it("ends on the destination", () => {
      expect(route.points).toHaveLength(3);
      expect(route.flag).toEqual([470, 70]);
    });
  });

  describe("with a turned and tilted disc", () => {
    const disc = followFrame(cab, 0, 400, 200);
    const centre = 100;
    const rim = 100 - 10;

    it("pins a goal behind to the bottom", () => {
      const { flag } = routeOnMap(disc, cab, [[-5000, 200]], 10);
      expect(flag[0]).toBeCloseTo(centre);
      expect(flag[1]).toBeCloseTo(centre + rim);
    });

    it("pins a goal ahead to the top", () => {
      const { flag } = routeOnMap(disc, cab, [[5000, 200]], 10);
      expect(flag[0]).toBeCloseTo(centre);
      expect(flag[1]).toBeCloseTo(centre - rim);
    });

    it("pins a goal behind-right on its side", () => {
      const goal: [number, number] = [-5000, -5000];
      const { flag } = routeOnMap(disc, cab, [goal], 10);
      expect(Math.hypot(flag[0] - centre, flag[1] - centre)).toBeCloseTo(rim);
      expect(flag[0]).toBeGreaterThan(centre);
      expect(flag[1]).toBeGreaterThan(centre);
    });

    it("keeps a near goal at its point", () => {
      const goal: [number, number] = [150, 180];
      const { flag } = routeOnMap(disc, cab, [goal], 10);
      expect(flag).toEqual(toFramePoint(disc, goal));
    });
  });
});

describe("pinFlag", () => {
  const { corners } = FLAG_GLYPH;
  const reach = ([x, y]: [number, number]) =>
    Math.max(...corners.map(([cx, cy]) => Math.hypot(x + cx - 100, y + cy - 100)));

  it.each(Array.from({ length: 16 }, (_, index) => (index * Math.PI) / 8))(
    "keeps the glyph inside at bearing %s",
    (bearing) => {
      const rim: [number, number] = [100 + 90 * Math.cos(bearing), 100 + 90 * Math.sin(bearing)];
      expect(reach(pinFlag(frame, rim, corners, 4))).toBeLessThanOrEqual(96 + 1e-9);
    },
  );

  it("touches the rim at a pinned flag", () => {
    expect(reach(pinFlag(frame, [100, 10], corners, 4))).toBeCloseTo(96);
  });

  it("keeps a flag that already fits", () => {
    expect(pinFlag(frame, [120, 130], corners, 4)).toEqual([120, 130]);
  });

  it("keeps the flag on its bearing", () => {
    const [x, y] = pinFlag(frame, [190, 100], corners, 4);
    expect(y).toBeCloseTo(100);
    expect(x).toBeLessThan(190);
  });

  describe("when the flag is at the centre", () => {
    it("leaves it there", () => {
      expect(pinFlag(frame, [100, 100], corners, 4)).toEqual([100, 100]);
    });
  });
});
