import { describe, expect, it } from "vitest";
import { BotPilot } from "./bots.ts";
import type { Customer } from "./customers.ts";
import { buildTestCity, buildTestRuntime, seededRandom } from "../test/fixtures.ts";
import { join, ofKind, park, run, setup } from "../test/simulation.ts";

describe("bots", () => {
  it("fills the world up to the target", () => {
    const { sim } = setup({ botTarget: 3 });
    const bots = [...sim.cabs()].filter((cab) => cab.profile.bot);
    expect(bots).toHaveLength(3);
    expect(sim.roster().every((entry) => entry.bot)).toBe(true);
  });

  it("makes room for each human", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    join(sim, "b");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(1);
  });

  it("returns when a human leaves", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    sim.leave("a");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(3);
  });

  it("picks up and delivers a fare", () => {
    const { sim, recorded } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    const events = run(sim, 120);
    expect(ofKind(events, "pickup").some((event) => event.net === bot!.net)).toBe(true);
    expect(ofKind(events, "dropoff").some((event) => event.net === bot!.net)).toBe(true);
    expect(recorded).toEqual([]);
  });

  it("leaves a customer reserved for another", () => {
    const { sim } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    sim.customers.trim(0, [], 0, 0);
    const reserved = sim.customers.release({
      destination: buildTestCity().landmarks[0]!,
      destinationIndex: 0,
      distance: 500,
      carried: { timeLimit: 60, timeLeft: 60 },
      position: [bot!.car.x + 3, bot!.car.y],
      reservedFor: 99,
      reservedUntil: 1000,
    });
    park(bot!, [bot!.car.x, bot!.car.y]);
    const taken = ofKind(run(sim, 10), "pickup").map((event) => event.customerId);
    expect(taken).not.toContain(reserved.id);
  });

  describe("with a customer just ahead", () => {
    function throttleFor(reservedFor: number | null): number {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      park(bot!, [0, -300]);
      const customer = {
        ...sim.customers.release({
          destination: buildTestCity().landmarks[0]!,
          destinationIndex: 0,
          distance: 500,
          carried: { timeLimit: 60, timeLeft: 60 },
          position: [3, -300],
          reservedFor: 0,
          reservedUntil: 0,
        }),
        reservedFor,
        reservedUntil: 1000,
      } satisfies Customer;
      const world = {
        now: 0,
        graph: buildTestRuntime().graph,
        customers: [customer],
        cabs: () => [bot!],
        takePlanSlot: () => true,
      };
      return new BotPilot(seededRandom()).decide(bot!, world, 1 / 30).input.throttle;
    }

    it("stops for a free one", () => {
      expect(throttleFor(null)).toBe(0);
    });

    it("drives past one reserved for another", () => {
      expect(throttleFor(99)).not.toBe(0);
    });
  });
});
