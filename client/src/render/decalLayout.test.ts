import type { Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { DECALS, decalQuads, uvRect, type DecalKind, type DecalPlacement } from "./decalLayout.ts";

const road = { kind: "minor", width: 8, bridge: false } as const;
const place = (kind: DecalKind, extra: Partial<DecalPlacement> = {}): DecalPlacement => ({
  kind,
  centre: [10, 20],
  up: [1, 0],
  tint: "white",
  road,
  ...extra,
});

describe("uvRect", () => {
  it("keeps every decal inside the atlas", () => {
    for (const kind of Object.keys(DECALS) as DecalKind[]) {
      const { u0, v0, u1, v1 } = uvRect(kind);
      expect(u0).toBeGreaterThanOrEqual(0);
      expect(v0).toBeGreaterThanOrEqual(0);
      expect(u1).toBeLessThanOrEqual(1);
      expect(v1).toBeLessThanOrEqual(1);
      expect(u1).toBeGreaterThan(u0);
      expect(v1).toBeGreaterThan(v0);
    }
  });

  it("gives no two decals the same cells", () => {
    const taken = new Set<string>();
    for (const { col, row, cols, rows } of Object.values(DECALS)) {
      for (let c = col; c < col + cols; c++) {
        for (let r = row; r < row + rows; r++) {
          expect(taken.has(`${c},${r}`)).toBe(false);
          taken.add(`${c},${r}`);
        }
      }
    }
  });

  describe("with an inset", () => {
    it("pulls the edges in by that many texels", () => {
      const flush = uvRect("arrow");
      const inset = uvRect("arrow", 1);
      expect(inset.u0 - flush.u0).toBeCloseTo(1 / 512);
      expect(flush.u1 - inset.u1).toBeCloseTo(1 / 512);
    });
  });
});

describe("decalQuads", () => {
  const whole = (placement: DecalPlacement) => {
    const quads = decalQuads(placement);
    const xs = quads.flatMap(({ corners }) => corners.map(([x]) => x));
    const ys = quads.flatMap(({ corners }) => corners.map(([, y]) => y));
    return { quads, xs, ys };
  };

  it("centres the decal on the placement", () => {
    const { xs, ys } = whole(place("arrow", { up: [0, 1] }));
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(10);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(20);
  });

  it("covers the decal's size", () => {
    const { xs, ys } = whole(place("arrow", { up: [0, 1] }));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(DECALS.arrow.width);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(DECALS.arrow.height);
  });

  it("cuts long decals into segments of at most 2 m", () => {
    for (const kind of Object.keys(DECALS) as DecalKind[]) {
      for (const { corners } of decalQuads(place(kind))) {
        const [a, b, , d] = corners;
        expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(2 + 1e-9);
        expect(Math.hypot(d[0] - a[0], d[1] - a[1])).toBeLessThanOrEqual(2 + 1e-9);
      }
    }
  });

  it("keeps a short decal in one piece", () => {
    expect(decalQuads(place("manhole"))).toHaveLength(1);
  });

  it("covers the whole art rect without gaps", () => {
    const { u0, v0, u1, v1 } = uvRect("zigzag", 0.5);
    const uvs = decalQuads(place("zigzag")).flatMap((quad) => quad.uvs);
    expect(Math.min(...uvs.map(([u]) => u))).toBeCloseTo(u0);
    expect(Math.max(...uvs.map(([u]) => u))).toBeCloseTo(u1);
    expect(Math.min(...uvs.map(([, v]) => v))).toBeCloseTo(v0);
    expect(Math.max(...uvs.map(([, v]) => v))).toBeCloseTo(v1);
  });

  it("points the top of the art along up", () => {
    const [quad] = decalQuads(place("manhole", { up: [1, 0] }));
    expect(quad!.corners[2][0]).toBeGreaterThan(quad!.corners[0][0]);
    expect(quad!.uvs[3][1]).toBeLessThan(quad!.uvs[0][1]);
  });

  it("winds counter-clockwise seen from above", () => {
    const ups: Vec2[] = [
      [1, 0],
      [0, 1],
      [-0.6, 0.8],
    ];
    for (const up of ups) {
      for (const { corners } of decalQuads(place("arrow", { up }))) {
        const [a, b, c] = corners;
        expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0);
      }
    }
  });

  it("flips the art sideways when mirrored", () => {
    const [plain] = decalQuads(place("arrowTurn"));
    const [mirrored] = decalQuads(place("arrowTurn", { mirror: true }));
    expect(plain!.uvs[0][0]).toBeLessThan(plain!.uvs[1][0]);
    expect(mirrored!.uvs[0][0]).toBeGreaterThan(mirrored!.uvs[1][0]);
  });
});
