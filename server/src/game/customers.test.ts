import { CUSTOMERS, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, seededRandom } from "../test/fixtures.ts";
import { CustomerPool, customerTarget } from "./customers.ts";

const city = buildTestCity();
const kiosk = city.landmarks.find((landmark) => landmark.id === "kiosk")!.position;

function pool(hotspots: string[] = []) {
  return new CustomerPool(city, hotspots, seededRandom(3));
}

function share(customers: CustomerPool, [x, y]: Vec2, radius: number): number {
  const near = customers.all.filter(
    (c) => Math.hypot(c.position[0] - x, c.position[1] - y) <= radius,
  );
  return near.length / customers.all.length;
}

describe("customerTarget", () => {
  it("scales 12 + 0.6 per cab within 12-120", () => {
    expect([0, 20, 100, 500].map(customerTarget)).toEqual([12, 24, 72, 120]);
  });
});

describe("CustomerPool", () => {
  describe("with hotspots", () => {
    it("spawns about half at hotspots", () => {
      const customers = pool(["kiosk"]);
      customers.replenish(1000, []);
      const base = pool();
      base.replenish(1000, []);
      const hotspotShare = share(customers, kiosk, CUSTOMERS.hotspotRadius);
      expect(hotspotShare).toBeGreaterThan(0.45);
      expect(hotspotShare).toBeGreaterThan(share(base, kiosk, CUSTOMERS.hotspotRadius) + 0.3);
    });
  });

  describe("with an empty cab", () => {
    it("spawns extra customers near it", () => {
      const cab: Vec2 = [-390, -300];
      const near = pool();
      near.replenish(1000, [cab]);
      const base = pool();
      base.replenish(1000, []);
      const radius = CUSTOMERS.nearEmptyCabRadius;
      expect(share(near, cab, radius)).toBeGreaterThan(share(base, cab, radius) + 0.1);
    });
  });

  describe("when a shift starts", () => {
    it("spawns a customer within the radius", () => {
      const customers = pool();
      const spot: Vec2 = [300, -300];
      const customer = customers.ensureNear(spot, CUSTOMERS.firstCustomerRadius, 1, 0)!;
      const [x, y] = customer.position;
      expect(Math.hypot(x - spot[0], y - spot[1])).toBeLessThanOrEqual(150);
    });

    it("reuses a customer already nearby", () => {
      const customers = pool();
      const first = customers.ensureNear([300, -300], 150, 1, 0);
      expect(customers.ensureNear([310, -300], 150, 1, 0)).toBe(first);
      expect(customers.all).toHaveLength(1);
    });
  });

  describe("with a reserved customer", () => {
    function reserved() {
      const customers = pool();
      const released = customers.release({
        destination: city.landmarks[0]!,
        destinationIndex: 0,
        distance: 500,
        carried: { timeLimit: 40, timeLeft: 30 },
        position: [0, 0],
        reservedFor: 7,
        reservedUntil: 1.5,
      });
      return { customers, released };
    }

    it("hides it from others until expiry", () => {
      const { customers, released } = reserved();
      expect(customers.takeNearest(0, 0, 9, 8, 1)).toBeNull();
      expect(customers.takeNearest(0, 0, 9, 8, 1.5)).toBe(released);
    });

    it("hands it to the holder", () => {
      const { customers, released } = reserved();
      expect(customers.takeNearest(0, 0, 9, 7, 0)).toBe(released);
    });
  });

  describe("when over target", () => {
    it("retires customers nobody can see", () => {
      const customers = pool();
      customers.replenish(20, []);
      const watcher: Vec2 = [0, -300];
      customers.trim(5, [watcher], 100);
      const seen = customers.all.every(
        (c) => Math.hypot(c.position[0] - watcher[0], c.position[1] - watcher[1]) <= 100,
      );
      expect(seen).toBe(true);
      expect(customers.all.length).toBeGreaterThanOrEqual(5);
    });
  });
});
