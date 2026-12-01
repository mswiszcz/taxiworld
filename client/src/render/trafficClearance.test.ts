import { describe, expect, it } from "vitest";
import type { Footprint } from "./contactShadows.ts";
import {
  CLEARANCE_FADE,
  SHOVE_LIFT,
  clearance,
  type Placed,
  type Shove,
} from "./trafficClearance.ts";

const CAB: Footprint = { length: 4.4, width: 2.1 };
const VAN: Footprint = { length: 5.2, width: 2.2 };
const cab: Placed = { x: 0, y: 0, heading: 0.3 };

function inside(point: [number, number], box: Placed, size: Footprint): boolean {
  const dx = point[0] - box.x;
  const dy = point[1] - box.y;
  const along = dx * Math.cos(box.heading) + dy * Math.sin(box.heading);
  const across = -dx * Math.sin(box.heading) + dy * Math.cos(box.heading);
  return Math.abs(along) < size.length / 2 - 1e-6 && Math.abs(across) < size.width / 2 - 1e-6;
}

function cornersAndEdges(box: Placed, size: Footprint): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const along = (i / 10 - 0.5) * size.length;
      const across = (j / 10 - 0.5) * size.width;
      points.push([
        box.x + along * Math.cos(box.heading) - across * Math.sin(box.heading),
        box.y + along * Math.sin(box.heading) + across * Math.cos(box.heading),
      ]);
    }
  }
  return points;
}

function overlaps(a: Placed, aSize: Footprint, b: Placed, bSize: Footprint): boolean {
  return (
    cornersAndEdges(a, aSize).some((point) => inside(point, b, bSize)) ||
    cornersAndEdges(b, bSize).some((point) => inside(point, a, aSize))
  );
}

function pushOf(car: Placed, lift = 0, from: Placed = cab): Shove {
  const push: Shove = { x: 0, y: 0 };
  clearance(car, VAN, from, CAB, lift, push);
  return push;
}

function shoved(car: Placed): Placed {
  const push = pushOf(car);
  return { ...car, x: car.x + push.x, y: car.y + push.y };
}

describe("clearance", () => {
  describe("when traffic overlaps the cab", () => {
    const placements: Placed[] = [];
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
      for (const distance of [0, 0.5, 1.5, 3, 4.5]) {
        for (const heading of [0, 0.7, 1.6, 2.9]) {
          placements.push({
            x: distance * Math.cos(angle),
            y: distance * Math.sin(angle),
            heading,
          });
        }
      }
    }

    it("pushes every drawn car clear of it", () => {
      const inside = placements.filter((car) => overlaps(shoved(car), VAN, cab, CAB));
      expect(inside).toEqual([]);
    });

    it("pushes away from the cab", () => {
      const car = { x: 3, y: 1, heading: 0.3 };
      const push = pushOf(car);
      expect(push.x * 3 + push.y * 1).toBeGreaterThan(0);
    });
  });

  describe("when traffic is near but clear", () => {
    const behind = (gap: number): Placed => ({
      x: -(CAB.length + VAN.length) / 2 - gap,
      y: 0,
      heading: 0,
    });
    const straight: Placed = { x: 0, y: 0, heading: 0 };
    const pushAt = (gap: number) => -pushOf(behind(gap), 0, straight).x;

    it("eases in before contact", () => {
      expect(pushAt(1)).toBeGreaterThan(0);
      expect(pushAt(1)).toBeLessThan(pushAt(0.5));
    });

    it("leaves cars past the fade alone", () => {
      expect(pushAt(CLEARANCE_FADE + 0.1)).toBeCloseTo(0, 9);
    });
  });

  describe("when a knocked car lands beside the cab", () => {
    const beside: Placed = { x: 0, y: 1.2, heading: 0 };
    const lifts = Array.from({ length: 101 }, (_, i) => (SHOVE_LIFT * (100 - i)) / 100);

    it("eases the shove in as it lands", () => {
      const pushes = lifts.map((lift) => {
        const push = pushOf(beside, lift);
        return Math.hypot(push.x, push.y);
      });
      const jumps = pushes.slice(1).map((push, i) => Math.abs(push - pushes[i]!));
      expect(Math.max(...jumps)).toBeLessThan(0.05);
      expect(pushes.at(-1)).toBeGreaterThan(0.5);
    });

    it("pushes nothing while it is airborne", () => {
      expect(pushOf(beside, SHOVE_LIFT)).toEqual({ x: 0, y: 0 });
    });
  });
});
