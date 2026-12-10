import { type Mesh } from "three";
import { describe, expect, it } from "vitest";
import {
  ATLAS_SIZE,
  beaconGlowGeometry,
  FLAG_CELLS,
  beaconSolidGeometry,
  COLUMN_HEIGHT,
  GOLD_COLUMN_RGB,
  GOLD_RING_TINT,
  PICKUP_CYAN,
  PICKUP_GREEN,
  beaconColumnGeometry,
  columnFade,
  fencePanelCount,
  fencePanelWidth,
  motionTime,
  glintCycle,
  pickupGlow,
  poseGlow,
} from "./markerGeometry.ts";
import { PickupRing } from "./markers.ts";

const RADIUS = 14;

function triangles(panels: number): number {
  const index = beaconSolidGeometry(RADIUS, panels).getIndex();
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

describe("fence panels", () => {
  it.each([
    [6, 1],
    [14, 1],
    [14, 0.35],
    [6, 0.35],
  ])("never overlap at radius %d and vfx %d", (radius, vfx) => {
    const count = fencePanelCount(radius, vfx);
    const spacing = (2 * Math.PI * radius) / count;
    expect(fencePanelWidth(radius, count)).toBeLessThan(spacing);
  });

  it("thin out with the profile", () => {
    expect(fencePanelCount(14, 0.35)).toBeLessThan(fencePanelCount(14, 1));
  });
});

describe("beaconSolidGeometry", () => {
  it("adds one two-triangle panel per post", () => {
    expect(triangles(30) - triangles(20)).toBe(10 * 2);
  });

  it("keeps UVs inside the atlas", () => {
    const uv = beaconSolidGeometry(RADIUS, 24).getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it("paints the flag cloth front and back with the chequer", () => {
    const uv = beaconSolidGeometry(RADIUS, 24).getAttribute("uv");
    const chequerEdge = FLAG_CELLS.cols / ATLAS_SIZE[0];
    let chequered = 0;
    for (let i = 0; i < uv.count; i++) if (uv.getX(i) < chequerEdge) chequered++;
    expect(chequered).toBe(2 * 12);
  });

  it("stands just outside the stop zone", () => {
    const geometry = beaconSolidGeometry(RADIUS, 24);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.z).toBeGreaterThan(RADIUS);
    expect(geometry.boundingBox!.max.z).toBeLessThan(RADIUS + 2);
  });

  it("keeps the fence below bumper height", () => {
    const position = beaconSolidGeometry(RADIUS, 24).getAttribute("position");
    const sway = beaconSolidGeometry(RADIUS, 24).getAttribute("sway");
    for (let i = 0; i < position.count; i++) {
      if (sway.getX(i) === 0 && position.getY(i) < 8) expect(position.getY(i)).toBeLessThan(1);
    }
  });

  it("sways only the cloth, most at its edge", () => {
    const sway = beaconSolidGeometry(RADIUS, 24).getAttribute("sway");
    const values = Array.from({ length: sway.count }, (_, i) => sway.getX(i));
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBeGreaterThan(4);
  });

  it("keeps the flag pole tall", () => {
    const geometry = beaconSolidGeometry(RADIUS, 24);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.y).toBeGreaterThanOrEqual(9);
  });
});

describe("motionTime", () => {
  it("passes the clock through", () => {
    expect(motionTime(2.5, false)).toBe(2.5);
  });

  it("freezes the clock with reduced motion", () => {
    expect(motionTime(2.5, true)).toBe(motionTime(9, true));
  });
});

describe("columnFade", () => {
  it("hides the column inside the zone", () => {
    expect(columnFade(RADIUS, RADIUS)).toBe(0);
    expect(columnFade(0, RADIUS)).toBe(0);
  });

  it("shows the whole column from outside", () => {
    expect(columnFade(RADIUS * 2, RADIUS)).toBe(1);
    expect(columnFade(175, RADIUS)).toBe(1);
  });

  it("fades in without a pop between", () => {
    const steps = Array.from({ length: 40 }, (_, i) =>
      columnFade(RADIUS + (i * RADIUS) / 20, RADIUS),
    );
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]!);
      expect(steps[i]! - steps[i - 1]!).toBeLessThan(0.2);
    }
  });
});

describe("beaconColumnGeometry", () => {
  const geometry = beaconColumnGeometry(RADIUS);
  geometry.computeBoundingBox();
  const color = geometry.getAttribute("color");

  it("keeps the tall column", () => {
    expect(geometry.boundingBox!.max.y).toBe(COLUMN_HEIGHT);
  });

  it("paints the column green by default and cab yellow when given GOLD_COLUMN_RGB", () => {
    expect(color.getX(0)).toBeCloseTo(0.2);
    expect(color.getY(0)).toBeCloseTo(1);
    expect(color.getZ(0)).toBeCloseTo(0.42);

    const gold = beaconColumnGeometry(RADIUS, GOLD_COLUMN_RGB).getAttribute("color");
    expect(gold.getX(0)).toBeCloseTo(1);
    expect(gold.getY(0)).toBeCloseTo(0.76);
    expect(gold.getZ(0)).toBeCloseTo(0.1);
  });

  it("stays a strong beam at the top", () => {
    const position = geometry.getAttribute("position");
    const top = Array.from({ length: color.count }, (_, i) => i).filter(
      (i) => position.getY(i) === COLUMN_HEIGHT,
    );
    for (const i of top) expect(color.getW(i)).toBeGreaterThanOrEqual(0.35);
  });
});

describe("beaconGlowGeometry", () => {
  const geometry = beaconGlowGeometry(RADIUS);
  geometry.computeBoundingBox();
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");

  it("paints a gold glow on the ground", () => {
    const gold = Array.from({ length: color.count }, (_, i) => i).filter(
      (i) =>
        position.getY(i) < 0.2 && color.getX(i) > color.getY(i) && color.getY(i) > color.getZ(i),
    );
    expect(gold.length).toBeGreaterThan(0);
  });

  it("paints the rings green by default and cab yellow when given GOLD_RING_TINT", () => {
    const ring = Array.from({ length: color.count }, (_, i) => i).filter(
      (i) => Math.abs(position.getY(i) - 0.3) < 1e-6,
    );
    const greens = ring.filter(
      (i) => color.getY(i) > color.getX(i) && color.getY(i) > color.getZ(i) && color.getY(i) >= 1.2,
    );
    expect(greens.length).toBeGreaterThan(0);

    const goldGeometry = beaconGlowGeometry(RADIUS, GOLD_RING_TINT);
    const goldPos = goldGeometry.getAttribute("position");
    const goldColor = goldGeometry.getAttribute("color");
    const goldRing = Array.from({ length: goldColor.count }, (_, i) => i).filter(
      (i) => Math.abs(goldPos.getY(i) - 0.3) < 1e-6,
    );
    const yellows = goldRing.filter(
      (i) =>
        goldColor.getX(i) > goldColor.getY(i) &&
        goldColor.getY(i) > goldColor.getZ(i) &&
        goldColor.getX(i) >= 1.2,
    );
    expect(yellows.length).toBeGreaterThan(0);
  });

  it("keeps the centre of the zone bare", () => {
    const flat = Array.from({ length: position.count }, (_, i) => i).filter(
      (i) => position.getY(i) < 0.2,
    );
    for (const i of flat) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeGreaterThanOrEqual(RADIUS * 0.5);
    }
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

  it("start at zero size", () => {
    const start = glintVertices(6, 0).slice(0, 6);
    expect(glintCycle(0, 6, 0)).toBe(0);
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
      const ring = new PickupRing(6, { vfx: 1, reducedMotion: true, bloom: true });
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

  it("supports cyan pickupGlow palette for colorblind mode", () => {
    const greenColor = pickupGlow(6, 4, PICKUP_GREEN).geometry.getAttribute("color");
    const cyanColor = pickupGlow(6, 4, PICKUP_CYAN).geometry.getAttribute("color");
    expect(greenColor.getY(0)).toBeGreaterThan(greenColor.getZ(0));
    expect(cyanColor.getZ(0)).toBeGreaterThan(cyanColor.getX(0));
  });
});
