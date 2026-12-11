import { INTEREST_RADIUS, RIVAL_DIRECTOR, type Vec2 } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../test/fixtures.ts";
import { carrying, join, park, setup } from "../test/simulation.ts";
import { RivalDirector } from "./rivalDirector.ts";

describe("RivalDirector", () => {
  it("evicts off-screen idle non-Crown/non-VIP bots before in-sight, carrying, or Crown bots", () => {
    const { sim } = setup({ botTarget: 0 });
    const human = join(sim, "human");
    park(human, [0, 0]);

    const crownBot = join(sim, "crown-bot", { bot: true });
    park(crownBot, [900, 0]);

    const nearIdleBot = join(sim, "near-idle", { bot: true });
    park(nearIdleBot, [100, 0]); // inside INTEREST_RADIUS (250 m)

    const farCarryingBot = join(sim, "far-carrying", { bot: true });
    carrying(sim, farCarryingBot);
    park(farCarryingBot, [800, 0]);

    const farIdleBot = join(sim, "far-idle", { bot: true });
    park(farIdleBot, [850, 0]);

    const director = new RivalDirector();
    const order = director.selectEvictionOrder(
      [crownBot, nearIdleBot, farCarryingBot, farIdleBot],
      [human],
      crownBot.net,
    );

    expect(order[0]).toBe(farIdleBot);
    expect(order.indexOf(farCarryingBot)).toBeLessThan(order.indexOf(nearIdleBot));
    expect(order.at(-1)).toBe(crownBot);
  });

  it("assigns matched destinations to nearby idle bots on human pickup and expires cleanly", () => {
    const { sim } = setup({ botTarget: 0 });
    const nearBot = join(sim, "near", { bot: true });
    park(nearBot, [200, 0]);

    const tooCloseBot = join(sim, "too-close", { bot: true });
    park(tooCloseBot, [30, 0]);

    const carryingBot = join(sim, "busy", { bot: true });
    carrying(sim, carryingBot);
    park(carryingBot, [220, 0]);

    const director = new RivalDirector();
    director.recordHumanPickup([0, 0], 7, [nearBot, tooCloseBot, carryingBot], 10);

    expect(director.consumeMatchedDestination(tooCloseBot.net, 12)).toBeNull();
    expect(director.consumeMatchedDestination(carryingBot.net, 12)).toBeNull();
    expect(director.consumeMatchedDestination(nearBot.net, 12)).toBe(7);
    // Consumed once
    expect(director.consumeMatchedDestination(nearBot.net, 12)).toBeNull();

    // Expired after matchWindowSeconds
    director.recordHumanPickup([0, 0], 9, [nearBot], 10);
    expect(
      director.consumeMatchedDestination(nearBot.net, 10 + RIVAL_DIRECTOR.matchWindowSeconds + 1),
    ).toBeNull();
  });

  it("relocates only distant idle non-Crown bots to off-screen spawns with cooldown", () => {
    const { sim } = setup({ botTarget: 0 });
    const human = join(sim, "human");
    park(human, [0, 0]);

    const farIdle = join(sim, "far-idle", { bot: true });
    park(farIdle, [950, 0]);

    const nearIdle = join(sim, "near-idle", { bot: true });
    park(nearIdle, [300, 0]);

    const crownFar = join(sim, "crown-far", { bot: true });
    park(crownFar, [1000, 0]);

    const spawns: Vec2[] = [
      [100, 0], // inside INTEREST_RADIUS -> rejected
      [350, 0], // valid off-screen near human (290..540)
      [-360, 0], // valid off-screen near human (290..540)
      [900, 0], // too far from human -> rejected
    ];

    const director = new RivalDirector();
    // Before relocateIntervalSeconds (3 s) nothing moves
    expect(
      director.planRelocations(
        [farIdle, nearIdle, crownFar],
        [human],
        crownFar.net,
        spawns,
        [[350, 0]],
        1,
        seededRandom(),
      ),
    ).toEqual([]);

    const orders = director.planRelocations(
      [farIdle, nearIdle, crownFar],
      [human],
      crownFar.net,
      spawns,
      [[350, 0]],
      RIVAL_DIRECTOR.relocateIntervalSeconds,
      seededRandom(),
    );
    expect(orders).toHaveLength(1);
    expect(orders[0]!.bot).toBe(farIdle);
    const distToHuman = Math.hypot(orders[0]!.position[0], orders[0]!.position[1]);
    expect(distToHuman).toBeGreaterThanOrEqual(INTEREST_RADIUS + 40);
    expect(distToHuman).toBeLessThanOrEqual(RIVAL_DIRECTOR.relocateMaxFromHuman);

    // Cooldown prevents re-relocating the same bot immediately
    farIdle.car.x = 950;
    const second = director.planRelocations(
      [farIdle],
      [human],
      null,
      spawns,
      [],
      RIVAL_DIRECTOR.relocateIntervalSeconds * 2,
      seededRandom(),
    );
    expect(second).toEqual([]);
  });
});
