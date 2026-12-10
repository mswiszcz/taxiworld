import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MINIMAP_MODE,
  cityFrame,
  depthScale,
  followFrame,
  groundRow,
  loadMinimapMode,
  nextMinimapMode,
  saveMinimapMode,
  boundsOnFrame,
  nearestForward,
  northAngle,
  toFramePoint,
} from "./minimapMode.ts";

function stubStorage(store = new Map<string, string>()) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  return store;
}

function stubBrokenStorage() {
  const fail = () => {
    throw new Error("denied");
  };
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
}

afterEach(() => vi.unstubAllGlobals());

const bounds = { minX: -1000, minY: -500, maxX: 1000, maxY: 500 };

describe("nextMinimapMode", () => {
  it.each([
    ["mini", "standard"],
    ["standard", "overlay"],
    ["overlay", "mini"],
  ] as const)("steps from %s to %s", (from, to) => {
    expect(nextMinimapMode(from)).toBe(to);
  });
});

describe("loadMinimapMode", () => {
  describe("with a stored mode", () => {
    beforeEach(() => stubStorage());

    it.each(["mini", "standard", "overlay"] as const)("returns the saved %s mode", (mode) => {
      saveMinimapMode(mode);
      expect(loadMinimapMode()).toBe(mode);
    });
  });

  describe("without a stored mode", () => {
    beforeEach(() => stubStorage());

    it("defaults to standard", () => {
      expect(DEFAULT_MINIMAP_MODE).toBe("standard");
      expect(loadMinimapMode()).toBe("standard");
    });
  });

  describe("with an invalid or non-persisted stored value", () => {
    it.each(["full", "small", "garbage"])("ignores %s and defaults to standard", (value) => {
      stubStorage(new Map([["taxiworld.minimap", value]]));
      expect(loadMinimapMode()).toBe("standard");
    });
  });

  describe("when storage throws", () => {
    beforeEach(() => stubBrokenStorage());

    it("defaults to standard and saves without throwing", () => {
      expect(loadMinimapMode()).toBe("standard");
      expect(() => saveMinimapMode("mini")).not.toThrow();
    });
  });

  describe("without storage at all", () => {
    it("defaults to standard", () => {
      vi.stubGlobal("localStorage", undefined);
      expect(loadMinimapMode()).toBe("standard");
    });
  });
});

const cab: [number, number] = [100, 200];
const headings = [
  ["east", 0],
  ["north", Math.PI / 2],
  ["west", Math.PI],
  ["south", -Math.PI / 2],
  ["north-west", 2.2],
] as const;

const offset = (heading: number, forward: number, right: number): [number, number] => [
  cab[0] + Math.cos(heading) * forward + Math.sin(heading) * right,
  cab[1] + Math.sin(heading) * forward - Math.cos(heading) * right,
];

describe("followFrame", () => {
  describe.each(headings)("when heading %s", (_, heading) => {
    const frame = followFrame(cab, heading, 600, 300);

    it("draws the cab at the disc centre", () => {
      const [x, y] = toFramePoint(frame, cab);
      expect(x).toBeCloseTo(150);
      expect(y).toBeCloseTo(150);
    });

    it("draws a point ahead above the centre", () => {
      const [x, y] = toFramePoint(frame, offset(heading, 100, 0));
      expect(x).toBeCloseTo(150);
      expect(y).toBeLessThan(150);
    });

    it("draws a point behind below the centre", () => {
      const [x, y] = toFramePoint(frame, offset(heading, -100, 0));
      expect(x).toBeCloseTo(150);
      expect(y).toBeGreaterThan(150);
    });

    it("draws a point to the right right of it", () => {
      const [x, y] = toFramePoint(frame, offset(heading, 0, 100));
      expect(x).toBeGreaterThan(150);
      expect(y).toBeCloseTo(150);
    });
  });

  describe("with the tilt", () => {
    const frame = followFrame(cab, 0, 600, 300);

    it("shrinks distance ahead", () => {
      const ahead = 150 - toFramePoint(frame, offset(0, 100, 0))[1];
      const behind = toFramePoint(frame, offset(0, -100, 0))[1] - 150;
      expect(ahead).toBeLessThan(behind);
    });

    it("narrows the road far ahead", () => {
      const near = toFramePoint(frame, offset(0, 0, 50))[0] - 150;
      const far = toFramePoint(frame, offset(0, 300, 50))[0] - 150;
      expect(far).toBeLessThan(near);
    });
  });
});

describe("northAngle", () => {
  it.each([
    ["north", Math.PI / 2, 0],
    ["east", 0, -Math.PI / 2],
    ["west", Math.PI, Math.PI / 2],
  ] as const)("when heading %s turns it to match", (_, heading, angle) => {
    expect(northAngle(followFrame(cab, heading, 600, 300))).toBeCloseTo(angle);
  });

  it("when heading south points it down", () => {
    const angle = northAngle(followFrame(cab, -Math.PI / 2, 600, 300));
    expect(Math.abs(angle)).toBeCloseTo(Math.PI);
  });

  it("when heading north-east tilts it left", () => {
    const angle = northAngle(followFrame(cab, Math.PI / 4, 600, 300));
    expect(angle).toBeLessThan(0);
    expect(angle).toBeGreaterThan(-Math.PI / 2);
  });

  it("with the city map keeps it up", () => {
    expect(northAngle(cityFrame(bounds, 1040, 540, 20))).toBeCloseTo(0);
  });
});

describe("cityFrame", () => {
  it("when wide fits the width", () => {
    const frame = cityFrame(bounds, 1040, 540, 20);
    expect(frame.centre).toEqual([0, 0]);
    expect(frame.metresPerPixel).toBe(2);
  });

  it("when tall fits the width of the city", () => {
    const frame = cityFrame(bounds, 540, 1040, 20);
    expect(frame.metresPerPixel).toBe(4);
    expect(toFramePoint(frame, [-1000, 500])).toEqual([20, 395]);
  });

  it("when frame is tiny clamps usable size to one pixel", () => {
    expect(cityFrame(bounds, 30, 30, 20).metresPerPixel).toBe(2000);
  });

  it("when city has no extent uses one metre per pixel", () => {
    const point = { minX: 5, minY: 5, maxX: 5, maxY: 5 };
    expect(cityFrame(point, 100, 100, 10).metresPerPixel).toBe(1);
  });
});

describe("toFramePoint", () => {
  const frame = cityFrame(bounds, 1040, 540, 20);

  it("maps the centre to the middle", () => {
    expect(toFramePoint(frame, [0, 0])).toEqual([520, 270]);
  });

  it("maps the north-west corner to the top left", () => {
    expect(toFramePoint(frame, [-1000, 500])).toEqual([20, 20]);
  });

  it("maps the south-east corner to the bottom right", () => {
    expect(toFramePoint(frame, [1000, -500])).toEqual([1020, 520]);
  });
});

describe("boundsOnFrame", () => {
  describe("with the city map", () => {
    it("maps the four corners", () => {
      const frame = cityFrame(bounds, 1040, 540, 20);
      expect(boundsOnFrame(frame, bounds)).toEqual([
        [20, 520],
        [1020, 520],
        [1020, 20],
        [20, 20],
      ]);
    });
  });

  describe("when the city starts behind the near edge", () => {
    it("cuts the outline at the near edge", () => {
      const frame = followFrame([0, 0], Math.PI / 2, 600, 256);
      const outline = boundsOnFrame(frame, bounds);
      const nearRow = toFramePoint(frame, [0, nearestForward(frame)])[1];
      expect(outline).toHaveLength(4);
      expect(Math.max(...outline.map(([, row]) => row))).toBeCloseTo(nearRow);
    });
  });

  describe("when the city is wholly behind the cab", () => {
    it("has no outline", () => {
      const frame = followFrame([0, 5000], Math.PI / 2, 600, 256);
      expect(boundsOnFrame(frame, bounds)).toEqual([]);
    });
  });
});

describe("depthScale", () => {
  const frame = followFrame(cab, 0.7, 600, 300);

  it("keeps the cab at full size", () => {
    expect(depthScale(frame, cab)).toBeCloseTo(1);
  });

  it("shrinks marks far ahead", () => {
    expect(depthScale(frame, offset(0.7, 500, 0))).toBeLessThan(0.7);
  });

  it("grows marks behind the cab", () => {
    expect(depthScale(frame, offset(0.7, -200, 0))).toBeGreaterThan(1);
  });

  it("never drops below half size", () => {
    expect(depthScale(frame, offset(0.7, 5000, 0))).toBe(0.5);
  });

  it("never grows past 1.2", () => {
    expect(depthScale(frame, offset(0.7, -5000, 0))).toBe(1.2);
  });

  it("with the city map keeps full size", () => {
    expect(depthScale(cityFrame(bounds, 1040, 540, 20), [900, 400])).toBe(1);
  });
});

describe("groundRow", () => {
  it("shrinks the far edge 3× against the near", () => {
    const frame = followFrame(cab, 0, 600, 256);
    const far = groundRow(frame, 0).stretch;
    const near = groundRow(frame, 256).stretch;
    expect(far / near).toBeGreaterThan(3);
  });
});
