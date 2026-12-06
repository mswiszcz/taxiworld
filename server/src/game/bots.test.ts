import type { Vec2 } from "@taxiworld/shared";
import { describe, expect, it, vi } from "vitest";
import { BotPilot } from "./bots.ts";
import type { Customer } from "./customers.ts";
import { createCityRuntime } from "./simulation.ts";
import { buildTestCity, buildTestRuntime, seededRandom } from "../test/fixtures.ts";
import { join, ofKind, park, run, setup, waitingCustomer } from "../test/simulation.ts";
import { openFare } from "./fares.ts";

const walledBlock = {
  height: 20,
  base: 0,
  footprint: [
    [20, -120],
    [60, -120],
    [60, -80],
    [20, -80],
  ] satisfies Vec2[],
};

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

  describe("with a landmark inside a building", () => {
    it("delivers the fare at the kerb", () => {
      const city = buildTestCity();
      city.buildings = [walledBlock];
      city.landmarks = [{ id: "hall", name: "Hall", position: [40, -100] }];
      const { sim } = setup({ botTarget: 1, city: createCityRuntime("london", city) });
      const [bot] = [...sim.cabs()];
      const events = run(sim, 120);
      expect(ofKind(events, "dropoff").some((event) => event.net === bot!.net)).toBe(true);
    });
  });

  it("leaves a customer reserved for another", () => {
    const { sim } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    sim.customers.trim(0, [], 0, 0);
    const reserved = sim.customers.release({
      destination: buildTestCity().landmarks[0]!,
      destinationIndex: 0,
      distance: 500,
      passenger: "regular",
      later: [],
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
          passenger: "regular",
          later: [],
          carried: { timeLimit: 60, timeLeft: 60 },
          position: [3, -300],
          reservedFor: 0,
          reservedUntil: 0,
        }),
        reservedFor,
        reservedUntil: 1000,
      } satisfies Customer;
      const { graph, dropoffs } = buildTestRuntime();
      const world = {
        now: 0,
        graph,
        dropoffs,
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

  describe("with a group fare", () => {
    it("heads for the next stop when the leg changes", () => {
      const { sim } = setup({ botTarget: 1 });
      const [bot] = [...sim.cabs()];
      const { graph, dropoffs } = buildTestRuntime();
      const fare = openFare(waitingCustomer(sim), () => 60, [], [0, 0]);
      bot!.fare = fare;
      park(bot!, [0, 50]);
      const route = vi.spyOn(graph, "route");
      const world = {
        now: 0,
        graph,
        dropoffs,
        customers: [],
        cabs: () => [bot!],
        takePlanSlot: () => true,
      };
      const pilot = new BotPilot(seededRandom());
      pilot.decide(bot!, world, 1 / 30);
      fare.destinationIndex = 1 - fare.destinationIndex;
      pilot.decide(bot!, world, 1 / 30);
      expect(route).toHaveBeenLastCalledWith(expect.anything(), dropoffs[fare.destinationIndex]);
    });
  });
});
