import { PROP_RESPAWN_SECONDS, TIPS, adSlotProp, type AdSlot, type Prop } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { TEST_DAY, buildTestRuntime, profileFor, seededRandom } from "../test/fixtures.ts";
import { join, ofKind, park, run, send, setup, waitingCustomer } from "../test/simulation.ts";
import type { Cab } from "./cab.ts";
import type { Simulation } from "./simulation.ts";
import { World } from "./world.ts";

const ramp: Prop = {
  kind: "ramp",
  position: [-250, 200],
  heading: 0,
  length: 10,
  width: 7,
  height: 2.4,
};
const bin: Prop = { kind: "bin", position: [-250, 0], heading: 0 };
const billboard: AdSlot = { id: 4, kind: "billboard", position: [-250, 0], heading: Math.PI };

function launch(sim: Simulation, cab: Cab) {
  park(cab, [-300, 200]);
  cab.car.vx = 30;
  send(sim, cab.profile.id, { throttle: 1 });
  return run(sim, 3);
}

function carrier(sim: Simulation): Cab {
  const cab = join(sim, "a");
  const customer = waitingCustomer(sim, cab.net);
  customer.passenger = "regular";
  park(cab, [customer.position[0] + 3, customer.position[1]]);
  sim.step();
  return cab;
}

describe("stunts", () => {
  describe("with a ramp", () => {
    it("pays Air Time for a real jump", () => {
      const { sim } = setup({}, [ramp]);
      const cab = carrier(sim);
      const tips = ofKind(launch(sim, cab), "tip");
      expect(tips).toContainEqual(expect.objectContaining({ tip: "air", amount: TIPS.air.amount }));
    });

    it("marks the car airborne in flight", () => {
      const { sim } = setup({}, [ramp]);
      const cab = join(sim, "a");
      park(cab, [-300, 200]);
      cab.car.vx = 30;
      send(sim, "a", { throttle: 1 });
      let seen = false;
      for (let i = 0; i < 90 && !seen; i++) {
        sim.step();
        seen = sim.carView(cab).airborne;
      }
      expect(seen).toBe(true);
    });
  });

  describe("with a smashable bin", () => {
    function smashRun(sim: Simulation, cab: Cab) {
      park(cab, [-280, 0]);
      cab.car.vx = 20;
      send(sim, cab.profile.id, { throttle: 1 });
      return run(sim, 2);
    }

    it("breaks it and tips a carrier", () => {
      const { sim } = setup({}, [bin]);
      const cab = carrier(sim);
      const events = smashRun(sim, cab);
      expect(ofKind(events, "propBroken")).toEqual([{ kind: "propBroken", net: cab.net, prop: 0 }]);
      expect(ofKind(events, "tip")).toContainEqual(
        expect.objectContaining({ tip: "smash", amount: TIPS.smash.amount }),
      );
    });

    it("pays no tip without a fare", () => {
      const { sim } = setup({}, [bin]);
      const cab = join(sim, "a");
      cab.fare = null;
      expect(ofKind(smashRun(sim, cab), "tip")).toEqual([]);
    });

    it("restores it after 30 s", () => {
      const { sim } = setup({}, [bin]);
      smashRun(sim, join(sim, "a"));
      expect([...sim.world.brokenProps]).toEqual([0]);
      const events = run(sim, PROP_RESPAWN_SECONDS);
      expect(ofKind(events, "propRestored")).toEqual([{ kind: "propRestored", prop: 0 }]);
      expect([...sim.world.brokenProps]).toEqual([]);
    });

    it("keeps broken props per world", () => {
      const city = buildTestRuntime([], [bin]);
      const options = { botTarget: 0, random: seededRandom() };
      const first = new World("one", city, TEST_DAY, { record: () => undefined }, options);
      const second = new World("two", city, TEST_DAY, { record: () => undefined }, options);
      first.simulation.world.breakProp(0);
      const messages: unknown[] = [];
      first.add(profileFor("a"), { send: (m) => messages.push(m) });
      second.add(profileFor("b"), { send: (m) => messages.push(m) });
      expect(messages).toEqual([
        expect.objectContaining({ brokenProps: [0] }),
        expect.objectContaining({ brokenProps: [] }),
      ]);
    });
  });

  describe("with a billboard", () => {
    function billboardRun(sim: Simulation, cab: Cab) {
      park(cab, [-280, 4.5]);
      cab.car.vx = 20;
      send(sim, cab.profile.id, { throttle: 1 });
      return run(sim, 2);
    }

    function billboardSim() {
      return setup({ city: buildTestRuntime([], [], [billboard]) }).sim;
    }

    it("breaks a leg and tips a carrier", () => {
      const sim = billboardSim();
      const cab = carrier(sim);
      const events = billboardRun(sim, cab);
      expect(ofKind(events, "propBroken")).toEqual([
        { kind: "propBroken", net: cab.net, prop: adSlotProp(4) },
      ]);
      expect(ofKind(events, "tip")).toContainEqual(
        expect.objectContaining({ tip: "smash", amount: TIPS.smash.amount }),
      );
    });

    it("restores it after 30 s", () => {
      const sim = billboardSim();
      billboardRun(sim, join(sim, "a"));
      const events = run(sim, PROP_RESPAWN_SECONDS);
      expect(ofKind(events, "propRestored")).toEqual([
        { kind: "propRestored", prop: adSlotProp(4) },
      ]);
      expect([...sim.world.brokenProps]).toEqual([]);
    });
  });
});
