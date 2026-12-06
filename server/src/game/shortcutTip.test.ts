import { POACH, TIPS, type PassengerKind, type Shortcut } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity } from "../test/fixtures.ts";
import {
  deliver,
  join,
  ofKind,
  park,
  pickUp,
  run,
  send,
  setup,
  waitingCustomer,
} from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Customer, Leg } from "./customers.ts";
import { createCityRuntime, type Simulation } from "./simulation.ts";
import { comboMultiplier } from "./tips.ts";

const LANE_Y = -150;
const START_X = -350;
const SHORTCUT_COOLDOWN_SECONDS = 60;
const shortcut: Shortcut = {
  id: "test-dash",
  name: "Test Dash",
  path: [
    [-330, LANE_Y],
    [-270, LANE_Y],
  ],
  gates: [-330, -300, -270].map((x) => ({ left: [x, LANE_Y + 10], right: [x, LANE_Y - 10] })),
  maxSeconds: 10,
};

function world() {
  const city = createCityRuntime("london", { ...buildTestCity(), shortcuts: [shortcut] });
  return setup({ city });
}

function board(sim: Simulation, cab: Cab, passenger: PassengerKind = "regular", later: Leg[] = []) {
  Object.assign(waitingCustomer(sim, cab.net), { passenger, later });
  return pickUp(sim, cab);
}

function poachBy(sim: Simulation, attacker: Cab, victim: Cab): Customer {
  park(victim, [-300, LANE_Y + 40]);
  park(attacker, [-304.3, LANE_Y + 40]);
  attacker.car.vx = 15;
  const [poach] = ofKind(sim.step(), "poach");
  return sim.customers.all.find((customer) => customer.id === poach!.customerId)!;
}

function pickUpPoached(sim: Simulation, cab: Cab, customer: Customer) {
  park(cab, customer.position);
  sim.step();
  return cab.fare!;
}

function driveFrom(sim: Simulation, cab: Cab, x: number, seconds = 4) {
  park(cab, [x, LANE_Y]);
  cab.car.vx = 25;
  send(sim, cab.profile.id, { throttle: 1 });
  return ofKind(run(sim, seconds), "tip").filter((tip) => tip.tip === "shortcut");
}

describe("shortcut tip", () => {
  describe("with a regular fare", () => {
    it("pays once with the shortcut id", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      const fare = board(sim, cab);
      const before = fare.tips;
      const tips = driveFrom(sim, cab, START_X);
      expect(tips).toEqual([
        {
          kind: "tip",
          net: cab.net,
          tip: "shortcut",
          amount: TIPS.shortcut.amount,
          combo: 1,
          shortcut: "test-dash",
        },
      ]);
      expect(fare.tips).toBeCloseTo(before + TIPS.shortcut.amount);
    });

    it("pays nothing on a second pass", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      board(sim, cab);
      driveFrom(sim, cab, START_X);
      expect(driveFrom(sim, cab, START_X)).toEqual([]);
    });

    it("pays again for a new fare after the cooldown", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      board(sim, cab);
      driveFrom(sim, cab, START_X);
      deliver(sim, cab);
      run(sim, SHORTCUT_COOLDOWN_SECONDS);
      board(sim, cab);
      expect(driveFrom(sim, cab, START_X)).toHaveLength(1);
    });

    it("pays nothing for a new fare within the cooldown", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      board(sim, cab);
      driveFrom(sim, cab, START_X);
      deliver(sim, cab);
      board(sim, cab);
      expect(driveFrom(sim, cab, START_X)).toEqual([]);
    });

    describe("when the fare is poached", () => {
      it("does not pay the first cab again when it gets the customer back", () => {
        const { sim } = world();
        const first = join(sim, "a");
        const second = join(sim, "b");
        const fare = board(sim, first);
        fare.aboardSeconds = POACH.pickupImmunitySeconds;
        expect(driveFrom(sim, first, START_X)).toHaveLength(1);

        const customer = poachBy(sim, second, first);
        const stolen = pickUpPoached(sim, second, customer);
        expect(driveFrom(sim, second, START_X)).toHaveLength(1);

        stolen.aboardSeconds = POACH.pickupImmunitySeconds;
        const back = poachBy(sim, first, second);
        pickUpPoached(sim, first, back);
        expect(driveFrom(sim, first, START_X)).toEqual([]);
      });
    });

    it("pays a run started before pickup", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      cab.fare = null;
      driveFrom(sim, cab, -335, 0.4);
      board(sim, cab);
      expect(driveFrom(sim, cab, -310)).toHaveLength(1);
    });

    it("multiplies the combo of a tip before", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      board(sim, cab);
      park(cab, [START_X, LANE_Y]);
      cab.tips.pay("drift", sim.now);
      const [tip] = driveFrom(sim, cab, START_X);
      expect(tip).toMatchObject({
        combo: 2,
        amount: TIPS.shortcut.amount * comboMultiplier(2),
      });
    });

    describe("when the player reconnects mid-run", () => {
      it("keeps the run", () => {
        const { sim } = world();
        const cab = join(sim, "a");
        board(sim, cab);
        driveFrom(sim, cab, -335, 0.4);
        sim.park("a");
        sim.step();
        sim.resume("a");
        expect(driveFrom(sim, cab, -310)).toHaveLength(1);
      });
    });
  });

  describe("with a group fare", () => {
    it("pays once for the whole group", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      const first = waitingCustomer(sim, cab.net);
      const leg = {
        destination: first.destination,
        destinationIndex: first.destinationIndex,
        distance: 300,
      };
      const fare = board(sim, cab, "group", [leg]);
      expect(driveFrom(sim, cab, START_X)).toHaveLength(1);
      deliver(sim, cab);
      expect(cab.fare).toBe(fare);
      expect(driveFrom(sim, cab, START_X)).toEqual([]);
    });
  });

  describe("without a fare", () => {
    it("pays nothing", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      cab.fare = null;
      expect(driveFrom(sim, cab, START_X)).toEqual([]);
      expect(cab.stats.tips).toBe(0);
    });
  });

  describe("with a nervous fare", () => {
    it("pays nothing", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      const fare = board(sim, cab, "nervous");
      expect(driveFrom(sim, cab, START_X)).toEqual([]);
      expect(fare.tips).toBe(0);
    });
  });

  describe("with a thrill-seeker fare", () => {
    it("pays double", () => {
      const { sim } = world();
      const cab = join(sim, "a");
      board(sim, cab, "thrill");
      const [tip] = driveFrom(sim, cab, START_X);
      expect(tip?.amount).toBe(TIPS.shortcut.amount * 2);
    });
  });
});
