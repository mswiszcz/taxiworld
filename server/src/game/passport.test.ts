import { PASSPORT, TICK_DT, type StampView, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, buildTestRuntime, regularCustomers } from "../test/fixtures.ts";
import {
  carrying,
  deliver,
  join,
  ofKind,
  park,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
import type { Cab, CabProfile } from "./cab.ts";
import type { Simulation, SimulationOptions } from "./simulation.ts";

const { landmarks } = buildTestCity();
const [tower, kiosk] = buildTestRuntime().dropoffs as [Vec2, Vec2];
const TOWER = 0;
const KIOSK = 1;
const SPEEDY = 1;
const NORMAL = 0.3;
const SLOW = 0.1;
const MODE = { roundSeconds: 60, hardCapSeconds: 120, countdownSeconds: 0, sharedClock: false };

function driver(
  passport: StampView[] | null = [],
  overrides: Partial<CabProfile> = {},
  options: Partial<SimulationOptions> = {},
) {
  const { sim, recorded } = setup(options);
  const cab = join(sim, "a", { passport, ...overrides });
  cab.mission = null;
  regularCustomers(sim);
  return { sim, recorded, cab };
}

function aimAt(cab: Cab, index: number, share: number): void {
  const fare = cab.fare!;
  Object.assign(fare, { destinationIndex: index, destination: landmarks[index]! });
  fare.timeLeft = fare.timeLimit * share;
}

function dropAt(sim: Simulation, cab: Cab, index: number, share: number) {
  carrying(sim, cab);
  aimAt(cab, index, share);
  return ofKind(deliver(sim, cab), "dropoff")[0]!;
}

function clockOut(sim: Simulation, cab: Cab) {
  cab.timeLeft = 0.001;
  return sim.step();
}

describe("passport", () => {
  describe("with a human in a public world", () => {
    it("stamps a first delivery", () => {
      const { sim, cab } = driver();
      const dropoff = dropAt(sim, cab, TOWER, NORMAL);
      expect(dropoff).toMatchObject({ landmark: TOWER, stamp: "stamp", stampCoins: 10 });
      expect(cab.wallet).toBe(0);
      expect(cab.stats.coins).toBe(0);
      expect(cab.money).toBe(dropoff.earned);
    });

    it("golds a speedy first delivery", () => {
      const { sim, cab } = driver();
      const dropoff = dropAt(sim, cab, TOWER, SPEEDY);
      expect(dropoff).toMatchObject({ stamp: "gold", stampCoins: 20 });
      expect(cab.wallet).toBe(0);
    });

    it("stamps a slow delivery", () => {
      const { sim, cab } = driver();
      expect(dropAt(sim, cab, TOWER, SLOW)).toMatchObject({ rating: "slow", stamp: "stamp" });
    });

    it("pays nothing on a repeat", () => {
      const { sim, cab } = driver();
      dropAt(sim, cab, TOWER, NORMAL);
      const repeat = dropAt(sim, cab, TOWER, NORMAL);
      expect(repeat).toMatchObject({ stamp: null, stampCoins: 0 });
      expect(cab.wallet).toBe(0);
    });

    it("upgrades a stamp to gold", () => {
      const { sim, cab } = driver();
      dropAt(sim, cab, TOWER, NORMAL);
      expect(dropAt(sim, cab, TOWER, SPEEDY)).toMatchObject({ stamp: "gold", stampCoins: 10 });
      expect(cab.wallet).toBe(0);
    });

    it("pays nothing for a held stamp", () => {
      const { sim, cab } = driver([{ landmark: "tower", gold: false }]);
      expect(dropAt(sim, cab, TOWER, NORMAL)).toMatchObject({ stamp: null, stampCoins: 0 });
      expect(cab.wallet).toBe(0);
    });

    it("pays the page bonus", () => {
      const { sim, cab } = driver([{ landmark: "tower", gold: false }]);
      const dropoff = dropAt(sim, cab, KIOSK, NORMAL);
      expect(dropoff).toMatchObject({ stamp: "stamp", stampCoins: 10 + PASSPORT.pageCoins });
    });
  });

  describe("with a group fare", () => {
    it("stamps each leg's landmark", () => {
      const { sim, cab } = driver();
      const customer = waitingCustomer(sim, cab.net);
      const next = 1 - customer.destinationIndex;
      const leg = {
        destination: landmarks[next]!,
        destinationIndex: next,
        distance: Math.hypot(tower[0] - kiosk[0], tower[1] - kiosk[1]),
      };
      Object.assign(customer, { passenger: "group", later: [leg] });
      park(cab, [customer.position[0] + 3, customer.position[1]]);
      sim.step();
      const [first] = ofKind(deliver(sim, cab), "dropoff");
      const [second] = ofKind(deliver(sim, cab), "dropoff");
      expect(first).toMatchObject({ landmark: customer.destinationIndex, stamp: "gold" });
      expect(second).toMatchObject({ landmark: next, stamp: "gold" });
      expect([...cab.passport!.keys()].sort()).toEqual(["kiosk", "tower"]);
    });
  });

  describe("with a poached passenger", () => {
    it("stamps the poacher's passport", () => {
      const { sim, cab: victim } = driver();
      const poacher = join(sim, "poacher", { passport: [] });
      poacher.mission = null;
      carrying(sim, victim);
      park(victim, [0, 0]);
      park(poacher, [-4.3, 0]);
      poacher.car.vx = 15;
      const [poach] = ofKind(sim.step(), "poach");
      const customer = sim.customers.all.find((c) => c.id === poach!.customerId)!;
      park(poacher, [customer.position[0] + 3, customer.position[1]]);
      sim.step();
      expect(poacher.fare?.customerId).toBe(poach!.customerId);
      aimAt(poacher, TOWER, NORMAL);
      expect(ofKind(deliver(sim, poacher), "dropoff")[0]).toMatchObject({ stamp: "stamp" });
      expect(poacher.passport).toEqual(new Map([["tower", false]]));
      expect(victim.passport).toEqual(new Map());
    });
  });

  describe("with a failed fare", () => {
    it("stamps nothing", () => {
      const { sim, cab } = driver();
      carrying(sim, cab).timeLeft = TICK_DT / 2;
      park(cab, [-200, -150]);
      expect(ofKind(sim.step(), "fareFailed")).toHaveLength(1);
      expect(cab.passport).toEqual(new Map());
    });
  });

  describe("with a bot", () => {
    it("never stamps", () => {
      const { sim, cab } = driver([], { bot: true });
      expect(cab.passport).toBeNull();
      expect(dropAt(sim, cab, TOWER, SPEEDY)).toMatchObject({ stamp: null, stampCoins: 0 });
    });
  });

  describe("without a profile passport", () => {
    it("never stamps", () => {
      const { sim, cab } = driver(null);
      expect(dropAt(sim, cab, TOWER, SPEEDY)).toMatchObject({ stamp: null, stampCoins: 0 });
    });
  });

  describe("in a party world", () => {
    it("never stamps", () => {
      const { sim, cab } = driver([], {}, { party: MODE });
      sim.startRound(["a"]);
      sim.step();
      cab.mission = null;
      expect(cab.passport).toBeNull();
      expect(dropAt(sim, cab, TOWER, SPEEDY)).toMatchObject({ stamp: null, stampCoins: 0 });
    });
  });

  describe("at shift end", () => {
    it("lists the shift's stamps once", () => {
      const { sim, recorded, cab } = driver();
      dropAt(sim, cab, TOWER, NORMAL);
      dropAt(sim, cab, TOWER, SPEEDY);
      const [over] = ofKind(clockOut(sim, cab), "shiftOver");
      expect(recorded).toEqual([
        expect.objectContaining({ stamps: [{ landmark: "tower", gold: true }], walletEarned: 0 }),
      ]);
      expect(over).toMatchObject({ walletEarned: 0 });
    });

    it("lists the stamps when leaving", () => {
      const { sim, recorded, cab } = driver();
      dropAt(sim, cab, KIOSK, NORMAL);
      sim.leave("a");
      expect(recorded).toEqual([
        expect.objectContaining({ stamps: [{ landmark: "kiosk", gold: false }] }),
      ]);
    });
  });

  describe("when the next shift starts", () => {
    it("keeps the passport", () => {
      const { sim, recorded, cab } = driver();
      dropAt(sim, cab, TOWER, NORMAL);
      clockOut(sim, cab);
      sim.startShift("a");
      cab.mission = null;
      expect(dropAt(sim, cab, TOWER, NORMAL)).toMatchObject({ stamp: null, stampCoins: 0 });
      clockOut(sim, cab);
      expect(recorded.map((outcome) => outcome.stamps)).toEqual([
        [{ landmark: "tower", gold: false }],
        [],
      ]);
    });
  });
});
