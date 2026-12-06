import { type Mesh } from "three";
import { describe, expect, it } from "vitest";
import {
  beaconGlowGeometry,
  beaconSolidGeometry,
  COLUMN_HEIGHT,
  fencePostCount,
  glintPhase,
  pickupGlow,
  pickupGlowCount,
  poseGlow,
} from "./markerGeometry.ts";
import { PickupRing } from "./markers.ts";

const RADIUS = 14;

function triangles(posts: number): number {
  const index = beaconSolidGeometry(RADIUS, posts).getIndex();
  return (index?.count ?? 0) / 3;
}

function glintVertices(count: number, time: number, radius = RADIUS): number[][] {
  const { geometry, layout } = pickupGlow(radius, count);
  const positions = geometry.getAttribute("position").array as Float32Array;
  poseGlow(positions, layout, radius, time);
  const start = layout.glints.first * 3;
  return Array.from({ length: count * 6 }, (_, i) => [
    positions[start + i * 3]!,
    positions[start + i * 3 + 1]!,
    positions[start + i * 3 + 2]!,
  ]);
}

describe("fencePostCount", () => {
  it("keeps 16 posts at full effects", () => {
    expect(fencePostCount(1)).toBe(16);
  });

  it("thins the fence with the profile", () => {
    expect(fencePostCount(0.6)).toBeLessThan(fencePostCount(1));
  });

  it("never drops below half a fence", () => {
    expect(fencePostCount(0)).toBe(8);
  });
});

describe("beaconSolidGeometry", () => {
  it("adds one slab of 12 triangles per post", () => {
    expect(triangles(16) - triangles(8)).toBe(8 * 12);
  });

  it("keeps every texture coordinate inside the atlas", () => {
    const uv = beaconSolidGeometry(RADIUS, 16).getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it("stands the fence just outside the stop zone", () => {
    const geometry = beaconSolidGeometry(RADIUS, 16);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.z).toBeGreaterThan(RADIUS);
    expect(box.max.z).toBeLessThan(RADIUS + 2);
  });

  it("keeps the flag pole tall", () => {
    const geometry = beaconSolidGeometry(RADIUS, 16);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y).toBeGreaterThanOrEqual(9);
  });
});

describe("beaconGlowGeometry", () => {
  const geometry = beaconGlowGeometry(RADIUS);
  geometry.computeBoundingBox();
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");

  it("keeps the tall column", () => {
    expect(geometry.boundingBox!.max.y).toBe(COLUMN_HEIGHT);
  });

  it("paints a gold glow on the ground", () => {
    const gold = Array.from({ length: color.count }, (_, i) => i).filter(
      (i) =>
        position.getY(i) < 0.2 && color.getX(i) > color.getY(i) && color.getY(i) > color.getZ(i),
    );
    expect(gold.length).toBeGreaterThan(0);
  });

  it("fades the glow out at the zone edge", () => {
    const rim = Array.from({ length: position.count }, (_, i) => i).filter(
      (i) =>
        position.getY(i) < 0.2 && Math.hypot(position.getX(i), position.getZ(i)) > RADIUS - 1e-6,
    );
    expect(rim.length).toBeGreaterThan(0);
    for (const i of rim) expect(color.getX(i)).toBeCloseTo(0, 6);
  });
});

describe("pickupGlowCount", () => {
  it("is six at full effects", () => {
    expect(pickupGlowCount(1)).toBe(6);
  });

  it("never drops below three", () => {
    expect(pickupGlowCount(0)).toBe(3);
  });
});

describe("pickup glints", () => {
  it("rise as time passes", () => {
    const before = glintVertices(6, 0.3).map(([, y]) => y!);
    const after = glintVertices(6, 0.6).map(([, y]) => y!);
    expect(after).not.toEqual(before);
  });

  it("stay over the ring", () => {
    for (const time of [0, 0.7, 1.9, 5]) {
      for (const [x, , z] of glintVertices(6, time)) {
        expect(Math.hypot(x!, z!)).toBeLessThanOrEqual(RADIUS);
      }
    }
  });

  it("start from nothing and shrink back to nothing", () => {
    const start = glintVertices(6, 0).slice(0, 6);
    expect(glintPhase(0, 6, 0)).toBe(0);
    for (const vertex of start) expect(vertex).toEqual(start[0]);
  });

  it("repeat for the same time", () => {
    expect(glintVertices(6, 1.23)).toEqual(glintVertices(6, 1.23));
  });
});

describe("PickupRing", () => {
  const positions = (ring: PickupRing): number[] => {
    const mesh = ring.root.children[0] as Mesh;
    return Array.from(mesh.geometry.getAttribute("position").array);
  };

  describe("with reduced motion", () => {
    it("holds the same pose over time", () => {
      const ring = new PickupRing(6, { vfx: 1, reducedMotion: true });
      ring.show(0, 0, 0, 1);
      const first = positions(ring);
      ring.show(0, 0, 0, 2.5);
      expect(positions(ring)).toEqual(first);
    });
  });

  describe("with motion", () => {
    it("moves the sparkle over time", () => {
      const ring = new PickupRing(6);
      ring.show(0, 0, 0, 1);
      const first = positions(ring);
      ring.show(0, 0, 0, 1.5);
      expect(positions(ring)).not.toEqual(first);
    });
  });

  describe("when hidden", () => {
    it("is not drawn", () => {
      const ring = new PickupRing();
      ring.show(0, 0, 0, 0);
      ring.hide();
      expect(ring.root.visible).toBe(false);
    });
  });

  it("is one draw call", () => {
    expect(new PickupRing().root.children).toHaveLength(1);
  });
});
