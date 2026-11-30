import { describe, expect, it } from "vitest";
import { RoadGraph, type CustomerView, type Landmark, type Road } from "@taxiworld/shared";
import {
  CLOSE_RANGE,
  LOOK_AHEAD,
  Navigator,
  OFF_ROUTE,
  REPLAN_SECONDS,
  RETRY_SECONDS,
  aimPoint,
  bearingTo,
  navigationTarget,
  pickableCustomers,
  planRoute,
  progressOn,
  remainingRoute,
  replanDue,
  type NavigationTarget,
  type Route,
} from "./navigation.ts";

function customer(id: number, x: number, y: number): CustomerView {
  return { id, x, y, color: "red", destination: 0, reservedFor: null };
}

const eye: Landmark = { id: "eye", name: "London Eye", position: [0, 500] };
const landmarks = [eye];

describe("bearingTo", () => {
  it("is zero due east", () => {
    expect(bearingTo([0, 0], [10, 0])).toBe(0);
  });

  it("is π/2 due north", () => {
    expect(bearingTo([0, 0], [0, 10])).toBeCloseTo(Math.PI / 2);
  });
});

describe("navigationTarget", () => {
  const customers = [customer(1, 100, 0), customer(2, 10, 10), customer(3, -50, 0)];

  describe("without a fare", () => {
    it("points at the nearest customer", () => {
      const target = navigationTarget([0, 0], { fare: null }, customers, landmarks);
      expect(target?.kind === "customer" && target.customer.id).toBe(2);
    });

    it("is undefined with no customers", () => {
      expect(navigationTarget([0, 0], { fare: null }, [], landmarks)).toBeUndefined();
    });
  });

  describe("with a fare", () => {
    const fare = { customerId: 9, destination: 0, timeLeft: 20, timeLimit: 40, tips: 0 };

    it("points at the destination landmark", () => {
      expect(navigationTarget([0, 0], { fare }, customers, landmarks)?.position).toEqual([0, 500]);
    });

    it("is undefined for a bad index", () => {
      const lost = { ...fare, destination: 7 };
      expect(navigationTarget([0, 0], { fare: lost }, customers, landmarks)).toBeUndefined();
    });
  });
});

function street(points: Road["points"]): Road {
  return { kind: "minor", width: 8, bridge: false, points };
}

const grid = new RoadGraph([
  street([
    [0, 0],
    [200, 0],
  ]),
  street([
    [0, 0],
    [0, 200],
  ]),
  street([
    [200, 0],
    [200, 200],
  ]),
  street([
    [0, 200],
    [200, 200],
  ]),
]);

function customerAt(id: number, x: number, y: number): NavigationTarget {
  return { kind: "customer", position: [x, y], customer: customer(id, x, y) };
}

describe("planRoute", () => {
  it("follows the roads to the target", () => {
    const route = planRoute(grid, [50, 2], [customerAt(1, 200, 100)], 0)!;
    expect(route.points).toEqual([
      [50, 0],
      [200, 0],
      [200, 100],
    ]);
    expect(route.lengths.at(-1)).toBeCloseTo(250);
  });

  it("prefers the shorter drive", () => {
    const across = customerAt(1, 100, 198);
    const round = customerAt(2, 200, 190);
    const route = planRoute(grid, [100, 2], [across, round], 0)!;
    expect(route.target).toBe(round);
  });

  it("ends at an off-road target", () => {
    const route = planRoute(grid, [50, 2], [customerAt(1, 100, -6)], 0)!;
    expect(route.points.at(-1)).toEqual([100, -6]);
  });

  describe("without a road network", () => {
    it("plans nothing", () => {
      expect(planRoute(new RoadGraph([]), [0, 0], [customerAt(1, 5, 5)], 0)).toBeUndefined();
    });
  });
});

describe("progressOn", () => {
  const route = planRoute(grid, [0, 0], [customerAt(1, 200, 200)], 0)!;

  it("measures distance along the route", () => {
    expect(progressOn(route, [150, 4]).along).toBeCloseTo(150);
  });

  it("measures how far off the route", () => {
    expect(progressOn(route, [150, 30]).offset).toBeCloseTo(30);
  });
});

describe("replanDue", () => {
  const route = { plannedAt: 10 } as Route;

  it("waits between plans", () => {
    expect(replanDue(route, { along: 0, offset: 0 }, 10 + REPLAN_SECONDS / 2)).toBe(false);
  });

  it("refreshes after the interval", () => {
    expect(replanDue(route, { along: 0, offset: 0 }, 10 + REPLAN_SECONDS)).toBe(true);
  });

  describe("when the cab leaves the route", () => {
    const astray = { along: 0, offset: OFF_ROUTE + 1 };

    it("replans soon", () => {
      expect(replanDue(route, astray, 10 + RETRY_SECONDS)).toBe(true);
    });

    it("still throttles replans", () => {
      expect(replanDue(route, astray, 10 + RETRY_SECONDS / 2)).toBe(false);
    });
  });
});

describe("aimPoint", () => {
  const route = planRoute(grid, [0, 0], [customerAt(1, 200, 200)], 0)!;

  it("looks ahead along the road", () => {
    const aim = aimPoint(route, { along: 190, offset: 0 }, [190, 0], [200, 200]);
    expect(aim[0]).toBeCloseTo(200);
    expect(aim[1]).toBeCloseTo(LOOK_AHEAD - 10);
  });

  describe("when the target is close", () => {
    it("points straight at it", () => {
      const target: [number, number] = [200, CLOSE_RANGE - 5];
      expect(aimPoint(route, { along: 200, offset: 0 }, [200, 0], target)).toEqual(target);
    });
  });
});

describe("remainingRoute", () => {
  it("drops the stretch already driven", () => {
    const route = planRoute(grid, [0, 0], [customerAt(1, 200, 100)], 0)!;
    expect(remainingRoute(route, 150)).toEqual([
      [150, 0],
      [200, 0],
      [200, 100],
    ]);
  });
});

describe("Navigator", () => {
  const waiting = [customer(1, 200, 150), customer(2, 10, 190)];

  describe("without a road graph", () => {
    it("aims straight at the target", () => {
      const guidance = new Navigator().update(0, [10, 2], { fare: null }, waiting, landmarks)!;
      expect(guidance.route).toBeUndefined();
      expect(guidance.aim).toEqual([10, 190]);
    });
  });

  describe("with a road graph", () => {
    function navigator(): Navigator {
      const nav = new Navigator();
      nav.useGraph(grid);
      return nav;
    }

    it("aims along the route", () => {
      const guidance = navigator().update(0, [100, 2], { fare: null }, waiting, landmarks)!;
      expect(guidance.aim[1]).toBeCloseTo(0);
      expect(guidance.aim[0]).toBeGreaterThan(100);
    });

    it("keeps the route between replans", () => {
      const nav = navigator();
      nav.update(0, [100, 2], { fare: null }, waiting, landmarks);
      const revision = nav.revision;
      nav.update(REPLAN_SECONDS / 2, [110, 2], { fare: null }, waiting, landmarks);
      expect(nav.revision).toBe(revision);
    });

    describe("when the target is taken", () => {
      it("replans at once", () => {
        const nav = navigator();
        const first = nav.update(0, [100, 2], { fare: null }, waiting, landmarks)!;
        const others = waiting.filter(
          (c) => c.id !== (first.target as { customer: CustomerView }).customer.id,
        );
        const next = nav.update(0.1, [100, 2], { fare: null }, others, landmarks)!;
        expect(next.target).not.toEqual(first.target);
      });
    });

    describe("with a fare", () => {
      const fare = { customerId: 9, destination: 0, timeLeft: 20, timeLimit: 40, tips: 0 };
      const corner: Landmark = { id: "corner", name: "Corner", position: [200, 200] };

      it("routes to the destination", () => {
        const nav = navigator();
        const guidance = nav.update(0, [100, 2], { fare }, waiting, [corner])!;
        expect(guidance.target.kind).toBe("destination");
        expect(guidance.route?.points.at(-1)).toEqual([200, 200]);
      });
    });
  });
});

describe("pickableCustomers", () => {
  const free = customer(1, 0, 0);
  const mine = { ...customer(2, 0, 0), reservedFor: 7 };
  const theirs = { ...customer(3, 0, 0), reservedFor: 8 };

  it("skips customers held for another cab", () => {
    expect(pickableCustomers([free, mine, theirs], 7)).toEqual([free, mine]);
  });
});
