import { describe, expect, it } from "vitest";
import { pointInPolygon, segmentsCross, type Vec2 } from "@taxiworld/shared";
import { WALL_SURFACE } from "../../facades.ts";
import { roofFurniture, roofPatches } from "./roofDetail.ts";

const ROOF = "#7C7770";

function square(x: number, y: number, size: number): [number, number][] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

describe("roofFurniture", () => {
  const block = square(100, 40, 40);
  const corners = (box: ReturnType<typeof roofFurniture>[number]): Vec2[] => {
    const [ux, uy] = [Math.cos(box.angle), Math.sin(box.angle)];
    const [hu, hv] = [box.size[0] / 2, box.size[2] / 2];
    return [
      [-hu, -hv],
      [hu, -hv],
      [hu, hv],
      [-hu, hv],
    ].map(([u, v]) => [box.at[0] + u! * ux - v! * uy, box.at[1] + u! * uy + v! * ux]);
  };

  it("furnishes a big flat roof", () => {
    expect(roofFurniture(block, ROOF).length).toBeGreaterThan(1);
  });

  it("is stable for the same footprint", () => {
    expect(roofFurniture(block, ROOF)).toEqual(roofFurniture(square(100, 40, 40), ROOF));
  });

  it("keeps every box on the roof", () => {
    const ell: Vec2[] = [
      [0, 0],
      [60, 0],
      [60, 15],
      [15, 15],
      [15, 50],
      [0, 50],
    ];
    for (const ring of [block, ell]) {
      const boxes = roofFurniture(ring, ROOF);
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(corners(box).every(([x, y]) => pointInPolygon(x, y, ring))).toBe(true);
      }
    }
  });

  it("never stacks boxes", () => {
    const roofs = Array.from({ length: 20 }, (_, i) => square(i * 53, i * 29, 22 + i));
    for (const ring of roofs) {
      const boxes = roofFurniture(ring, ROOF);
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const [ux, uy] = [Math.cos(a.angle), Math.sin(a.angle)];
          const [dx, dy] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
          const apart =
            Math.abs(dx * ux + dy * uy) >= (a.size[0] + b.size[0]) / 2 ||
            Math.abs(-dx * uy + dy * ux) >= (a.size[2] + b.size[2]) / 2;
          expect(apart).toBe(true);
        }),
      );
    }
  });

  describe("with a small roof", () => {
    it("adds nothing", () => {
      expect(roofFurniture(square(0, 0, 12), ROOF)).toEqual([]);
    });
  });

  it("renders plant and lifts in stucco", () => {
    const boxes = roofFurniture(block, ROOF);
    const tall = boxes.filter((box) => box.size[1] > 1);
    expect(tall.length).toBeGreaterThan(0);
    expect(new Set(tall.map((box) => box.surface))).toEqual(new Set([WALL_SURFACE.stucco]));
    expect(
      boxes.filter((box) => box.size[1] < 1).every((box) => box.surface === WALL_SURFACE.plain),
    ).toBe(true);
  });

  describe("with a slit in the roof", () => {
    it("keeps every box clear of it", () => {
      const slit: Vec2[] = [
        [0, 0],
        [40, 0],
        [40, 40],
        [12.2, 40],
        [12.2, 20],
        [11.8, 20],
        [11.8, 40],
        [0, 40],
      ];
      for (const { at, angle, size } of roofFurniture(slit, ROOF)) {
        const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
        const covered = slit.filter(([x, y]) => {
          const [dx, dy] = [x - at[0], y - at[1]];
          return (
            Math.abs(dx * ux + dy * uy) < size[0] / 2 && Math.abs(-dx * uy + dy * ux) < size[2] / 2
          );
        });
        expect(covered).toEqual([]);
      }
    });
  });

  describe("with a notch between samples", () => {
    it("keeps every box clear of its edges", () => {
      const notch: Vec2[] = [
        [0, 0],
        [40, 0],
        [40, 40],
        [19, 40],
        [20, 25],
        [15, 40],
        [0, 40],
      ];
      for (const box of roofFurniture(notch, ROOF)) {
        const outline = corners(box);
        const crossed = notch.some((a, i) =>
          outline.some((p, k) =>
            segmentsCross(a, notch[(i + 1) % notch.length]!, p, outline[(k + 1) % 4]!),
          ),
        );
        expect(crossed).toBe(false);
      }
    });
  });

  describe("with roofs of every shape", () => {
    it("keeps boxes 1 m back from the edge", () => {
      const strip: Vec2[] = [
        [0, 0],
        [48, -1.5],
        [48.2, 6],
        [0, 7.5],
      ];
      const away = ([x, y]: Vec2, ring: readonly Vec2[]) =>
        Math.min(
          ...ring.map(([ax, ay], i) => {
            const [bx, by] = ring[(i + 1) % ring.length]!;
            const [dx, dy] = [bx - ax, by - ay];
            const t = Math.max(
              0,
              Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
            );
            return Math.hypot(x - ax - t * dx, y - ay - t * dy);
          }),
        );
      const roofs = [
        strip,
        ...Array.from({ length: 20 }, (_, i) => square(i * 53, i * 29, 18 + i * 2)),
      ];
      for (const ring of roofs)
        for (const box of roofFurniture(ring, ROOF))
          for (const corner of corners(box)) expect(away(corner, ring)).toBeGreaterThan(0.999);
    });
  });

  describe("with a banded roof", () => {
    it("adds a ridge between bands", () => {
      const ridges = roofFurniture(square(0, 0, 60), ROOF).filter((box) => box.size[0] < 1);
      expect(ridges.length).toBe(roofPatches(square(0, 0, 60), ROOF).length - 1);
    });
  });
});

describe("roofPatches", () => {
  const ell: Vec2[] = [
    [0, 0],
    [80, 0],
    [80, 20],
    [20, 20],
    [20, 60],
    [0, 60],
  ];

  it("splits a big roof into bands", () => {
    expect(roofPatches(square(0, 0, 60), ROOF).length).toBeGreaterThan(1);
  });

  it("grows bands with the roof area", () => {
    const small = roofPatches(square(0, 0, 30), ROOF).length;
    expect(roofPatches(square(0, 0, 80), ROOF).length).toBeGreaterThan(small);
  });

  it("alternates tones", () => {
    const tones = new Set(roofPatches(square(0, 0, 60), ROOF).map((box) => box.color));
    expect(tones.size).toBeGreaterThan(1);
  });

  it("keeps patches on the roof", () => {
    for (const box of roofPatches(ell, ROOF)) {
      const [ux, uy] = [Math.cos(box.angle), Math.sin(box.angle)];
      const [hu, hv] = [box.size[0] / 2, box.size[2] / 2];
      for (const [u, v] of [
        [-hu, -hv],
        [hu, -hv],
        [hu, hv],
        [-hu, hv],
      ]) {
        const x = box.at[0] + u! * ux - v! * uy;
        const y = box.at[1] + u! * uy + v! * ux;
        expect(pointInPolygon(x, y, ell)).toBe(true);
      }
    }
  });

  it("is stable for the same footprint", () => {
    expect(roofPatches(ell, ROOF)).toEqual(roofPatches([...ell], ROOF));
  });

  describe("with a small roof", () => {
    it("adds nothing", () => {
      expect(roofPatches(square(0, 0, 20), ROOF)).toEqual([]);
    });
  });
});
