import type { Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { DECALS, decalQuad, uvRect, type DecalKind, type DecalPlacement } from "./decalLayout.ts";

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

describe("decalQuad", () => {
  it("centres the quad on the placement", () => {
    const { corners } = decalQuad(place("arrow", { up: [0, 1] }));
    const mid = corners.reduce((sum, [x, y]) => [sum[0]! + x / 4, sum[1]! + y / 4], [0, 0]);
    expect(mid[0]).toBeCloseTo(10);
    expect(mid[1]).toBeCloseTo(20);
  });

  it("makes the quad the decal's size", () => {
    const { corners } = decalQuad(place("arrow", { up: [0, 1] }));
    expect(Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1])).toBeCloseTo(
      DECALS.arrow.width,
    );
    expect(Math.hypot(corners[3][0] - corners[0][0], corners[3][1] - corners[0][1])).toBeCloseTo(
      DECALS.arrow.height,
    );
  });

  it("points the top of the art along up", () => {
    const { corners, uvs } = decalQuad(place("arrow", { up: [1, 0] }));
    expect(corners[2][0]).toBeGreaterThan(corners[0][0]);
    expect(uvs[3][1]).toBeLessThan(uvs[0][1]);
  });

  it("winds counter-clockwise seen from above", () => {
    const ups: Vec2[] = [
      [1, 0],
      [0, 1],
      [-0.6, 0.8],
    ];
    for (const up of ups) {
      const { corners } = decalQuad(place("manhole", { up }));
      const [a, b, c] = corners;
      expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0);
    }
  });

  it("flips the art sideways when mirrored", () => {
    const plain = decalQuad(place("arrowTurn"));
    const mirrored = decalQuad(place("arrowTurn", { mirror: true }));
    expect(mirrored.uvs[0][0]).toBe(plain.uvs[1][0]);
    expect(mirrored.uvs[1][0]).toBe(plain.uvs[0][0]);
  });
});
