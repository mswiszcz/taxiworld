import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARTY_SETTINGS,
  RoadGraph,
  type CustomerView,
  type Landmark,
  type PartySettings,
  type Road,
  type Vec2,
} from "@taxiworld/shared";
import {
  CLOSE_RANGE,
  LOOK_AHEAD,
  Navigator,
  OFF_ROUTE,
  REPLAN_SECONDS,
  RETRY_SECONDS,
  aimPoint,
  bearingTo,
  gpsOn,
  metresLeft,
  navigationTarget,
  nearestCustomer,
  unheldCustomers,
  planRoute,
  progressOn,
  remainingRoute,
  replanDue,
  type NavigationTarget,
  type Route,
} from "./navigation.ts";

function customer(id: number, x: number, y: number): CustomerView {
  return { id, x, y, color: "red", destination: 0, passenger: "regular", stops: 1 };
}

const eye: Landmark = { id: "eye", name: "London Eye", position: [0, 500] };
const landmarks = [eye];
const dropoffs: Vec2[] = [[3, 480]];

describe("bearingTo", () => {
  it("is zero due east", () => {
    expect(bearingTo([0, 0], [10, 0])).toBe(0);
  });

  it("is π/2 due north", () => {
    expect(bearingTo([0, 0], [0, 10])).toBeCloseTo(Math.PI / 2);
  });
});

describe("nearestCustomer", () => {
  it("picks the closest one", () => {
    const near = customer(2, 10, 10);
    expect(nearestCustomer([0, 0], [customer(1, 100, 0), near, customer(3, -50, 0)])).toBe(near);
  });

  it("is undefined with nobody waiting", () => {
    expect(nearestCustomer([0, 0], [])).toBeUndefined();
  });
});

describe("unheldCustomers", () => {
  it("drops customers whose hold has not run out", () => {
    const holds = new Map([[2, 5]]);
    expect(unheldCustomers([customer(1, 0, 0), customer(2, 0, 0)], holds, 4.9)).toEqual([
      customer(1, 0, 0),
    ]);
  });

  it("keeps a customer again once its hold has run out", () => {
    const holds = new Map([[2, 5]]);
    expect(unheldCustomers([customer(2, 0, 0)], holds, 5)).toEqual([customer(2, 0, 0)]);
  });

  it("keeps everyone without holds", () => {
    const waiting = [customer(1, 0, 0), customer(2, 0, 0)];
    expect(unheldCustomers(waiting, new Map(), 0)).toEqual(waiting);
  });
});

describe("navigationTarget", () => {
  describe("without a fare", () => {
    it("has no target", () => {
      expect(navigationTarget({ fare: null }, landmarks, dropoffs)).toBeUndefined();
    });
  });

  describe("with a fare", () => {
    const fare = {
      customerId: 9,
      destination: 0,
      timeLeft: 20,
      timeLimit: 40,
      tips: 0,
      passenger: "regular" as const,
      bonus: 0,
      stopsLeft: 0,
    };

    it("points at the drop-off point", () => {
      expect(navigationTarget({ fare }, landmarks, dropoffs)?.position).toEqual([3, 480]);
    });

    it("keeps the destination landmark", () => {
      expect(navigationTarget({ fare }, landmarks, dropoffs)?.landmark).toBe(eye);
    });

    it("is undefined for a bad index", () => {
      const lost = { ...fare, destination: 7 };
      expect(navigationTarget({ fare: lost }, landmarks, dropoffs)).toBeUndefined();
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

function spotAt(x: number, y: number): NavigationTarget {
  return { position: [x, y], landmark: { id: `${x},${y}`, name: "Spot", position: [x, y] } };
}

describe("planRoute", () => {
  it("follows the roads to the target", () => {
    const route = planRoute(grid, [50, 2], spotAt(200, 100), 0)!;
    expect(route.points).toEqual([
      [50, 0],
      [200, 0],
      [200, 100],
    ]);
    expect(route.lengths.at(-1)).toBeCloseTo(250);
  });

  it("ends at an off-road target", () => {
    const route = planRoute(grid, [50, 2], spotAt(100, -6), 0)!;
    expect(route.points.at(-1)).toEqual([100, -6]);
  });

  describe("without a road network", () => {
    it("plans nothing", () => {
      expect(planRoute(new RoadGraph([]), [0, 0], spotAt(5, 5), 0)).toBeUndefined();
    });
  });
});

describe("progressOn", () => {
  const route = planRoute(grid, [0, 0], spotAt(200, 200), 0)!;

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
  const route = planRoute(grid, [0, 0], spotAt(200, 200), 0)!;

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
    const route = planRoute(grid, [0, 0], spotAt(200, 100), 0)!;
    expect(remainingRoute(route, 150)).toEqual([
      [150, 0],
      [200, 0],
      [200, 100],
    ]);
  });
});

describe("metresLeft", () => {
  const route = planRoute(grid, [0, 0], spotAt(200, 100), 0)!;
  const guided = (along: number) => ({ target: spotAt(200, 100), route, along });

  describe("with a route", () => {
    it("counts the road still to drive", () => {
      expect(metresLeft(guided(150), [150, 0])).toBeCloseTo(150);
    });

    describe("when driven past the end", () => {
      it("clamps to zero", () => {
        expect(metresLeft(guided(400), [200, 100])).toBe(0);
      });
    });
  });

  describe("without a route", () => {
    it("measures the straight line to the target", () => {
      const target = spotAt(30, 40);
      expect(metresLeft({ target, route: undefined, along: 0 }, [0, 0])).toBeCloseTo(50);
    });
  });
});

describe("Navigator", () => {
  const fare = {
    customerId: 9,
    destination: 0,
    timeLeft: 20,
    timeLimit: 40,
    tips: 0,
    passenger: "regular" as const,
    bonus: 0,
    stopsLeft: 0,
  };
  const corner: Landmark = { id: "corner", name: "Corner", position: [200, 200] };

  describe("without a fare", () => {
    it("guides nowhere", () => {
      const nav = new Navigator();
      nav.useGraph(grid);
      expect(
        nav.update(0, [100, 2], { fare: null }, [corner], [corner.position], true),
      ).toBeUndefined();
      expect(nav.route).toBeUndefined();
    });
  });

  describe("without a road graph", () => {
    it("aims straight at the target", () => {
      const guidance = new Navigator().update(
        0,
        [10, 2],
        { fare },
        [corner],
        [corner.position],
        true,
      )!;
      expect(guidance.route).toBeUndefined();
      expect(guidance.aim).toEqual([200, 200]);
    });
  });

  describe("with a road graph", () => {
    function navigator(): Navigator {
      const nav = new Navigator();
      nav.useGraph(grid);
      return nav;
    }

    it("routes to the destination", () => {
      const guidance = navigator().update(
        0,
        [100, 2],
        { fare },
        [corner],
        [corner.position],
        true,
      )!;
      expect(guidance.target.landmark).toBe(corner);
      expect(guidance.route?.points.at(-1)).toEqual([200, 200]);
    });

    it("aims along the route", () => {
      const guidance = navigator().update(
        0,
        [100, 2],
        { fare },
        [corner],
        [corner.position],
        true,
      )!;
      expect(guidance.aim[1]).toBeCloseTo(0);
      expect(guidance.aim[0]).toBeGreaterThan(100);
    });

    it("keeps the route between replans", () => {
      const nav = navigator();
      nav.update(0, [100, 2], { fare }, [corner], [corner.position], true);
      const revision = nav.revision;
      nav.update(REPLAN_SECONDS / 2, [110, 2], { fare }, [corner], [corner.position], true);
      expect(nav.revision).toBe(revision);
    });

    describe("without GPS", () => {
      it("aims straight at the target", () => {
        const guidance = navigator().update(
          0,
          [100, 2],
          { fare },
          [corner],
          [corner.position],
          false,
        )!;
        expect(guidance.route).toBeUndefined();
        expect(guidance.aim).toEqual([200, 200]);
      });

      it("measures the straight line", () => {
        const guidance = navigator().update(
          0,
          [100, 2],
          { fare },
          [corner],
          [corner.position],
          false,
        )!;
        expect(metresLeft(guidance, [100, 2])).toBeCloseTo(Math.hypot(100, 198));
      });

      it("drops a planned route", () => {
        const nav = navigator();
        nav.update(0, [100, 2], { fare }, [corner], [corner.position], true);
        nav.update(0.1, [100, 2], { fare }, [corner], [corner.position], false);
        expect(nav.route).toBeUndefined();
      });

      it("plans a new route when GPS comes back", () => {
        const nav = navigator();
        nav.update(0, [100, 2], { fare }, [corner], [corner.position], true);
        const planned = nav.revision;
        nav.update(0.1, [100, 2], { fare }, [corner], [corner.position], false);
        nav.update(0.2, [100, 2], { fare }, [corner], [corner.position], true);
        expect(nav.route).toBeDefined();
        expect(nav.revision).toBeGreaterThan(planned);
      });
    });

    describe("when the fare is delivered", () => {
      it("drops the route", () => {
        const nav = navigator();
        nav.update(0, [100, 2], { fare }, [corner], [corner.position], true);
        nav.update(0.1, [100, 2], { fare: null }, [corner], [corner.position], true);
        expect(nav.route).toBeUndefined();
      });
    });
  });
});

describe("gpsOn", () => {
  const party = (gps: boolean): PartySettings => ({ ...DEFAULT_PARTY_SETTINGS, gps });

  it("is on when both allow it", () => {
    expect(gpsOn(true, party(true))).toBe(true);
  });

  it("is off when the player turns it off", () => {
    expect(gpsOn(false, party(true))).toBe(false);
  });

  it("is off when the party turns it off", () => {
    expect(gpsOn(true, party(false))).toBe(false);
  });

  it("is off when both turn it off", () => {
    expect(gpsOn(false, party(false))).toBe(false);
  });

  describe("without a party", () => {
    it("follows the player", () => {
      expect(gpsOn(true, undefined)).toBe(true);
      expect(gpsOn(false, undefined)).toBe(false);
    });
  });
});
