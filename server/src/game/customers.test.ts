import {
  CUSTOMERS,
  GROUP,
  PASSENGERS,
  PASSENGER_KINDS,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, buildTestRuntime, seededRandom } from "../test/fixtures.ts";
import {
  CAB_CLEARANCE,
  CustomerPool,
  customerTarget,
  inSight,
  type Customer,
  type Release,
  type Watcher,
} from "./customers.ts";

const city = buildTestCity();
const { dropoffs } = buildTestRuntime();
const kiosk = city.landmarks.find((landmark) => landmark.id === "kiosk")!.position;

function pool(hotspots: string[] = []) {
  return new CustomerPool(city, dropoffs, hotspots, seededRandom(3));
}

const grid: Pick<CityData, "spawnPoints" | "landmarks"> = {
  spawnPoints: Array.from({ length: 31 * 31 }, (_, i): Vec2 => [
    -300 + (i % 31) * 20,
    -300 + Math.floor(i / 31) * 20,
  ]),
  landmarks: [{ id: "far", name: "Far", position: [900, 900] }],
};

function gridPool(seed = 3) {
  return new CustomerPool(grid, [[900, 900]], [], seededRandom(seed));
}

const east: Watcher = { net: 1, position: [0, 0], heading: 0 };

function gapTo(customer: { position: Vec2 }, [x, y]: Vec2): number {
  return Math.hypot(customer.position[0] - x, customer.position[1] - y);
}

function around(customers: CustomerPool, [x, y]: Vec2) {
  return customers.all.filter((c) => {
    const gap = gapTo(c, [x, y]);
    return gap >= CUSTOMERS.aroundMin && gap <= CUSTOMERS.aroundMax;
  });
}

function poolOf(points: Vec2[], seed = 3) {
  const spawns: Pick<CityData, "spawnPoints" | "landmarks"> = {
    spawnPoints: points,
    landmarks: [{ id: "far", name: "Far", position: [900, 900] }],
  };
  return new CustomerPool(spawns, [[900, 900]], [], seededRandom(seed));
}

function viewOf(customers: CustomerPool, cab: Watcher) {
  return customers.all.filter((c) => {
    const gap = gapTo(c, cab.position);
    const turn = Math.abs(
      Math.atan2(c.position[1] - cab.position[1], c.position[0] - cab.position[0]) - cab.heading,
    );
    return gap >= 25 && gap <= 110 && Math.min(turn, Math.PI * 2 - turn) <= Math.PI / 4;
  });
}

function releaseAt(position: Vec2): Release {
  return {
    destination: city.landmarks[0]!,
    destinationIndex: 0,
    distance: 500,
    passenger: "regular",
    later: [],
    carried: { timeLimit: 40, timeLeft: 30 },
    position,
    reservedFor: 7,
    reservedUntil: 0,
  };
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
  describe("without a drop-off for a landmark", () => {
    it("never sends a fare there", () => {
      const customers = new CustomerPool(city, [null, dropoffs[1]!], [], seededRandom(3));
      customers.replenish(200, [], 0);
      expect(customers.all.length).toBeGreaterThan(0);
      expect(customers.all.every((c) => c.destinationIndex === 1)).toBe(true);
    });
  });

  describe("with hotspots", () => {
    it("spawns about half at hotspots", () => {
      const customers = pool(["kiosk"]);
      customers.replenish(1000, [], 0);
      const base = pool();
      base.replenish(1000, [], 0);
      const hotspotShare = share(customers, kiosk, CUSTOMERS.hotspotRadius);
      expect(hotspotShare).toBeGreaterThan(0.45);
      expect(hotspotShare).toBeGreaterThan(share(base, kiosk, CUSTOMERS.hotspotRadius) + 0.3);
    });
  });

  describe("when refreshed around an empty cab", () => {
    function surrounded(seed = 3) {
      const customers = gridPool(seed);
      customers.refresh([east], [east], 0);
      return customers;
    }

    it("puts interested people in the band", () => {
      for (let seed = 1; seed <= 10; seed++) {
        const near = around(surrounded(seed), east.position);
        expect(near.length, `seed ${seed}`).toBe(CUSTOMERS.aroundEmptyCab);
      }
    });

    it("puts two people in the cab's view", () => {
      for (let seed = 1; seed <= 10; seed++) {
        expect(viewOf(surrounded(seed), east), `seed ${seed}`).toHaveLength(2);
      }
    });

    it("adds none when two are already in view", () => {
      const customers = surrounded();
      const before = viewOf(customers, east).map((c) => c.id);
      customers.refresh([east], [east], 1);
      expect(viewOf(customers, east).map((c) => c.id)).toEqual(before);
    });

    it("never spawns behind the cab", () => {
      const behind = poolOf([
        ...Array.from({ length: 9 }, (_, i): Vec2 => [-150, -40 + i * 10]),
        [38.6, 46],
        [38.6, -46],
      ]);
      behind.refresh([east], [east], 0);
      expect(behind.all).not.toEqual([]);
      expect(behind.all.filter((c) => gapTo(c, east.position) <= 110)).toEqual([]);
    });

    it("prefers points nearest the heading line", () => {
      const customers = poolOf([
        [70, 0],
        [70, 10],
        [60, 40],
        [40, 30],
        [60, -60],
      ]);
      customers.refresh([east], [east], 0);
      expect(customers.all.map((c) => c.position)).toEqual([
        [70, 0],
        [60, 40],
      ]);
    });

    it("keeps view spawns off other cabs", () => {
      const other: Watcher = { net: 2, position: [70, 0], heading: Math.PI };
      const customers = poolOf([
        [70, 0],
        [60, 40],
        [40, 30],
      ]);
      customers.refresh([east, other], [east], 0);
      expect(customers.all.map((c) => c.position)).toEqual([
        [60, 40],
        [40, 30],
      ]);
    });

    it("adds one when a view one is held", () => {
      const customers = gridPool();
      customers.refresh([east], [east], 0);
      const [held] = viewOf(customers, east);
      Object.assign(held!, { reservedFor: 7, reservedUntil: 100 });
      customers.refresh([east], [east], 1);
      expect(viewOf(customers, east)).toHaveLength(3);
    });

    it("counts one held for the seeker in view", () => {
      const customers = gridPool();
      customers.refresh([east], [east], 0);
      const [held] = viewOf(customers, east);
      Object.assign(held!, { reservedFor: east.net, reservedUntil: 100 });
      customers.refresh([east], [east], 1);
      expect(viewOf(customers, east)).toHaveLength(2);
    });

    it("spawns none when the band has no points", () => {
      const customers = poolOf([[120, 0]]);
      customers.refresh([east], [east], 0);
      expect(customers.all).toEqual([]);
    });

    it("spreads the rest in different sectors", () => {
      for (let seed = 1; seed <= 10; seed++) {
        const customers = surrounded(seed);
        const view = new Set(viewOf(customers, east));
        const rest = customers.all.filter((c) => !view.has(c));
        const sectors = new Set(
          rest.map((c) => {
            const angle = Math.atan2(c.position[1], c.position[0]);
            return Math.floor((((angle + Math.PI * 2) % (Math.PI * 2)) / Math.PI) * 3);
          }),
        );
        expect(sectors.size, `seed ${seed}`).toBe(rest.length);
      }
    });

    it("tops up only what is missing", () => {
      const customers = surrounded();
      const before = customers.all.map((c) => c.id);
      customers.refresh([east], [east], 1);
      expect(customers.all.map((c) => c.id)).toEqual(before);
    });

    it("keeps clear of other cabs", () => {
      const other: Watcher = { net: 2, position: [-100, 0], heading: Math.PI };
      const customers = gridPool();
      customers.refresh([east, other], [east], 0);
      expect(customers.all.filter((c) => inSight(c.position, other))).toEqual([]);
    });

    it("stops at the pool cap", () => {
      const customers = gridPool();
      customers.replenish(CUSTOMERS.max, [], 0);
      for (const customer of customers.all) customer.position = [900, 900];
      customers.refresh([east], [east], 0);
      expect(customers.all).toHaveLength(CUSTOMERS.max);
    });
  });

  describe("when a customer's time is up", () => {
    const behind: Vec2 = [-100, 0];

    function waitingAt(position: Vec2) {
      const customers = gridPool();
      customers.replenish(1, [], 0);
      const customer = customers.all[0]!;
      customer.position = position;
      return { customers, customer };
    }

    it("lets an ignored one go", () => {
      const { customers } = waitingAt(behind);
      customers.refresh([east], [], CUSTOMERS.lifetimeMax);
      expect(customers.all).toEqual([]);
    });

    it("keeps one before its time", () => {
      const { customers, customer } = waitingAt(behind);
      customers.refresh([east], [], CUSTOMERS.lifetimeMin - 1);
      expect(customers.all).toEqual([customer]);
    });

    it("keeps one ahead of a cab", () => {
      const { customers, customer } = waitingAt([150, 10]);
      customers.refresh([east], [], CUSTOMERS.lifetimeMax);
      expect(customers.all).toEqual([customer]);
    });

    it("keeps one beside a cab", () => {
      const { customers, customer } = waitingAt([-CUSTOMERS.aroundMin + 5, 0]);
      customers.refresh([east], [], CUSTOMERS.lifetimeMax);
      expect(customers.all).toEqual([customer]);
    });

    it("keeps one still held for a cab", () => {
      const { customers, customer } = waitingAt(behind);
      customer.reservedUntil = CUSTOMERS.lifetimeMax + 1;
      customers.refresh([east], [], CUSTOMERS.lifetimeMax);
      expect(customers.all).toEqual([customer]);
    });

    it("keeps a dropped passenger", () => {
      const customers = gridPool();
      const dropped = customers.release(releaseAt(behind));
      customers.refresh([east], [], 1000);
      expect(customers.all).toEqual([dropped]);
    });

    it("replaces an unseen one elsewhere", () => {
      const customers = gridPool();
      customers.refresh([east], [east], 0);
      const first = customers.all.slice();
      customers.refresh([east], [east], CUSTOMERS.lifetimeMax);
      const gone = first.filter((c) => !customers.all.includes(c));
      expect(gone.length).toBeGreaterThan(0);
      expect(gone.every((c) => !inSight(c.position, east))).toBe(true);
      expect(around(customers, east.position)).toHaveLength(CUSTOMERS.aroundEmptyCab);
    });
  });

  describe("when a hold ends", () => {
    function held(reservedUntil: number) {
      const customers = pool();
      customers.replenish(1, [], 0);
      const customer = customers.all[0]!;
      Object.assign(customer, { reservedFor: 7, reservedUntil });
      return { customers, customer };
    }

    it("trims a customer whose hold expired", () => {
      const { customers } = held(5);
      customers.trim(0, [], 0, 10);
      expect(customers.all).toEqual([]);
    });

    it("keeps a customer whose hold is active", () => {
      const { customers, customer } = held(5);
      customers.trim(0, [], 0, 4);
      expect(customers.all).toEqual([customer]);
    });
  });

  describe("with a reserved customer", () => {
    function reserved() {
      const customers = pool();
      const released = customers.release({
        destination: city.landmarks[0]!,
        destinationIndex: 0,
        distance: 500,
        passenger: "regular",
        later: [],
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

  describe("with a cab on a stop", () => {
    it("spawns nobody under the cab", () => {
      const customers = pool();
      const cab: Vec2 = [0, -300];
      customers.replenish(40, [{ net: 1, position: cab, heading: 0 }], 0);
      expect(customers.all.filter((c) => gapTo(c, cab) < CAB_CLEARANCE)).toEqual([]);
    });
  });

  describe("with a cab watching", () => {
    it("spawns nobody in its sight", () => {
      const customers = gridPool();
      customers.replenish(100, [east], 0);
      expect(customers.all.filter((c) => inSight(c.position, east))).toEqual([]);
    });
  });

  describe("when over target", () => {
    it("retires customers nobody can see", () => {
      const customers = pool();
      customers.replenish(20, [], 0);
      const watcher: Vec2 = [0, -300];
      customers.trim(5, [watcher], 100, 0);
      const seen = customers.all.every(
        (c) => Math.hypot(c.position[0] - watcher[0], c.position[1] - watcher[1]) <= 100,
      );
      expect(seen).toBe(true);
      expect(customers.all.length).toBeGreaterThanOrEqual(5);
    });
  });
});

describe("passenger kinds", () => {
  const row: Pick<CityData, "spawnPoints" | "landmarks"> = {
    spawnPoints: Array.from({ length: 40 }, (_, i): Vec2 => [i * 25, 0]),
    landmarks: [0, 300, 600, 900, 1200, 2400].map((x, i) => ({
      id: `l${i}`,
      name: `L${i}`,
      position: [x, 1000],
    })),
  };
  const rowDropoffs = row.landmarks.map((landmark) => landmark.position);

  function spawned(count: number, seed = 5): Customer[] {
    const customers = new CustomerPool(row, rowDropoffs, [], seededRandom(seed));
    customers.replenish(count, [], 0);
    return [...customers.all];
  }

  function shareOf(customers: Customer[], kind: string): number {
    return customers.filter((c) => c.passenger === kind).length / customers.length;
  }

  it("rolls kinds in their shares", () => {
    const customers = spawned(4000);
    for (const kind of PASSENGER_KINDS) {
      expect(shareOf(customers, kind), kind).toBeCloseTo(PASSENGERS[kind].share / 100, 1);
    }
  });

  describe("with a group", () => {
    const groups = spawned(4000).filter((c) => c.passenger === "group");

    it("wants 2 or 3 drop-offs", () => {
      const stops = new Set(groups.map((c) => 1 + c.later.length));
      expect([...stops].sort()).toEqual([GROUP.minStops, GROUP.maxStops]);
    });

    it("chains distinct landmarks in the band", () => {
      for (const group of groups) {
        const indexes = [group.destinationIndex, ...group.later.map((leg) => leg.destinationIndex)];
        expect(new Set(indexes).size).toBe(indexes.length);
        group.later.forEach((leg, i) => {
          const [fx, fy] = rowDropoffs[indexes[i]!]!;
          const [tx, ty] = rowDropoffs[leg.destinationIndex]!;
          expect(leg.distance).toBeCloseTo(Math.hypot(tx - fx, ty - fy));
          expect(leg.distance).toBeGreaterThanOrEqual(GROUP.legMinDistance);
          expect(leg.distance).toBeLessThanOrEqual(GROUP.legMaxDistance);
        });
      }
    });
  });

  describe("without a later leg in reach", () => {
    it("turns a group regular", () => {
      const customers = gridPool();
      customers.replenish(2000, [], 0);
      const all = [...customers.all];
      expect(shareOf(all, "group")).toBe(0);
      expect(all.every((c) => c.later.length === 0)).toBe(true);
      expect(shareOf(all, "regular")).toBeCloseTo(
        (PASSENGERS.regular.share + PASSENGERS.group.share) / 100,
        1,
      );
    });
  });

  it("sends kind and stops in the view", () => {
    const customers = new CustomerPool(row, rowDropoffs, [], seededRandom(5));
    customers.replenish(400, [], 0);
    const group = customers.all.find((c) => c.passenger === "group")!;
    expect(customers.view(group)).toMatchObject({
      passenger: "group",
      stops: 1 + group.later.length,
    });
  });

  describe("when released", () => {
    it("keeps kind and legs", () => {
      const customers = gridPool();
      const later = [{ destination: grid.landmarks[0]!, destinationIndex: 0, distance: 600 }];
      const released = customers.release({ ...releaseAt([0, 0]), passenger: "group", later });
      expect(released).toMatchObject({ passenger: "group", later });
      expect(customers.view(released)).toMatchObject({ passenger: "group", stops: 2 });
    });
  });
});

describe("viewpoint approaches", () => {
  const route: Pick<CityData, "spawnPoints" | "landmarks"> = {
    spawnPoints: [
      [0, 0],
      [40, 0],
      [80, 0],
      [600, 0],
      [760, 0],
    ],
    landmarks: [
      { id: "near", name: "Near", position: [400, 0] },
      { id: "tower", name: "Tower", position: [800, 40] },
    ],
  };
  const routeDropoffs: Vec2[] = [
    [400, 0],
    [800, 0],
  ];
  const towerStop = { landmark: 1, stop: 3 };
  const always = () => 0;

  function approachPool(approaches = [towerStop]) {
    return new CustomerPool(route, routeDropoffs, [], always, approaches);
  }

  function spawned(customers: CustomerPool, count: number) {
    customers.replenish(count, [], 0);
    return customers.all;
  }

  describe("with an approach stop", () => {
    it("spawns there bound for the landmark", () => {
      const [first] = spawned(approachPool(), 1);
      expect(first).toMatchObject({ position: [600, 0], destinationIndex: 1 });
      expect(first!.destination.id).toBe("tower");
    });

    it("keeps one customer per stop", () => {
      const customers = spawned(approachPool(), 3);
      expect(customers.filter((customer) => customer.position[0] === 600)).toHaveLength(1);
    });

    it("lets a surround spawn there pick its own destination", () => {
      const customers = approachPool();
      customers.refresh([], [{ net: 1, position: [400, 0], heading: 0 }], 0);
      const [first] = customers.all;
      expect(first).toMatchObject({ position: [600, 0], destinationIndex: 0 });
      expect(first!.destination.id).toBe("near");
    });
  });

  describe("with a stop near the drop-off", () => {
    it("ignores the approach", () => {
      const close = { landmark: 1, stop: 4 };
      expect(Math.hypot(760 - 800, 0)).toBeLessThan(CUSTOMERS.minFareDistance);
      const [first] = spawned(approachPool([close]), 1);
      expect(first!.position).toEqual([0, 0]);
    });
  });

  describe("without the landmark's drop-off", () => {
    it("ignores the approach", () => {
      const customers = new CustomerPool(route, [routeDropoffs[0]!, null], [], always, [towerStop]);
      const [first] = spawned(customers, 1);
      expect(first!.position).toEqual([0, 0]);
    });
  });

  describe("with rank-restricted allowed passengers", () => {
    it("replenishes and surrounds only with allowed kinds", () => {
      const customers = gridPool(7);
      const watcher: Watcher = {
        net: 1,
        position: [0, 0],
        heading: 0,
        allowedPassengers: ["regular", "impatient", "vip"],
      };
      customers.refresh([watcher], [watcher], 0);
      customers.replenish(40, [watcher], 0, null, watcher.allowedPassengers);
      expect(customers.all.length).toBeGreaterThanOrEqual(CUSTOMERS.aroundEmptyCab);
      for (const customer of customers.all) {
        expect(["regular", "impatient", "vip"]).toContain(customer.passenger);
      }
    });

    it("skips out-of-tier customers in takeNearest and nearestAvailable", () => {
      const customers = pool();
      customers.replenish(1, [], 0);
      const first = customers.all[0]!;
      first.passenger = "nervous";
      const [x, y] = first.position;
      expect(customers.nearestAvailable(x, y, 9, 1, 0, ["regular", "impatient", "vip"])).toBeNull();
      expect(customers.takeNearest(x, y, 9, 1, 0, ["regular", "impatient", "vip"])).toBeNull();
      expect(customers.takeNearest(x, y, 9, 1, 0, ["nervous"])).toBe(first);
    });
  });
});
