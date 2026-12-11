import { BASH, TIPS, hasEffect, speedOf, type GameEvent } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { carrying, join, ofKind, park, run, send, setup } from "../test/simulation.ts";

describe("slipstream drafting & slingshot bash", () => {
  it("builds draft charge with free Nitro trickle, triggers Slingshot +20% speed & tip, and empowers Bash/Yoink", () => {
    const { sim } = setup();
    const leader = join(sim, "leader");
    const drafter = join(sim, "drafter");
    leader.item = null;
    drafter.item = null;

    const vipFare = carrying(sim, leader);
    vipFare.passenger = "vip";
    vipFare.aboardSeconds = 5;
    carrying(sim, drafter);

    // Put both cabs on the wide flat southern road (y = -400) heading east.
    park(leader, [18, -400], 0);
    leader.car.vx = 25;
    park(drafter, [0, -400], 0);
    drafter.car.vx = 25;
    drafter.car.nitro = 0.2;
    drafter.bashCooldownUntil = sim.now + 2.5;

    const slingshotEvents: Extract<GameEvent, { kind: "slingshot" }>[] = [];
    for (let i = 0; i < 40; i++) {
      send(sim, "leader", { throttle: 1 });
      send(sim, "drafter", { throttle: 1 });
      const events = sim.step();
      slingshotEvents.push(...ofKind(events, "slingshot"));
      if (i === 10) {
        const self = sim.selfState(drafter);
        expect(self.draft).toBeGreaterThan(0);
        expect(self.draftLeader).toBe(leader.net);
        expect(drafter.car.nitro).toBeGreaterThan(0.2);
      }
      if (slingshotEvents.length > 0) {
        const tip = ofKind(events, "tip").find(
          (e) => e.net === drafter.net && e.tip === "slingshot",
        );
        expect(tip?.amount).toBe(TIPS.slingshot.amount);
        break;
      }
    }

    expect(slingshotEvents).toHaveLength(1);
    expect(slingshotEvents[0]).toMatchObject({ net: drafter.net, leader: leader.net });
    expect(hasEffect(drafter.effects, "slingshot")).toBe(true);
    expect(sim.selfState(drafter).bashCooldown).toBeUndefined();

    // Maintain throttle while Slingshot is active to accelerate above base maxSpeed (+20%).
    for (let i = 0; i < 15; i++) {
      send(sim, "drafter", { throttle: 1 });
      send(sim, "leader", { throttle: 1 });
      sim.step();
    }
    expect(speedOf(drafter.car)).toBeGreaterThan(drafter.spec.maxSpeed);

    // Slingshot Bash fires at extended range (18m -> 24m) and Yoinks the VIP.
    const gap = BASH.lockRange + 2.5;
    park(drafter, [100, -400], 0);
    drafter.car.vx = 30;
    park(leader, [100 + gap, -400], 0);
    leader.car.vx = 5;
    sim.requestBash("drafter");
    const firstTick = sim.step();
    const bash = ofKind(firstTick, "bash").find((e) => e.net === drafter.net);
    expect(bash?.target).toBe(leader.net);
    expect(bash?.slingshot).toBe(true);

    const bashEvents = [...firstTick, ...run(sim, 0.5)];
    const poach = ofKind(bashEvents, "poach").find((e) => e.net === drafter.net);
    expect(poach?.victim).toBe(leader.net);
    expect(poach?.instant).toBe(true);
    expect(leader.fare).toBeNull();
  });

  it("allows a Slingshot boost-ram to Yoink a VIP without spending Nitro", () => {
    const { sim } = setup();
    const leader = join(sim, "leader");
    const drafter = join(sim, "drafter");
    const vipFare = carrying(sim, leader);
    vipFare.passenger = "vip";
    vipFare.aboardSeconds = 5;

    park(leader, [18, -400], 0);
    leader.car.vx = 24;
    park(drafter, [0, -400], 0);
    drafter.car.vx = 24;
    drafter.car.nitro = 0;

    // Charge slipstream until Slingshot triggers, then zero nitro and ram directly.
    let launched = false;
    for (let i = 0; i < 40; i++) {
      send(sim, "leader", { throttle: 1 });
      send(sim, "drafter", { throttle: 1 });
      const events = sim.step();
      if (ofKind(events, "slingshot").some((e) => e.net === drafter.net)) {
        launched = true;
        break;
      }
    }
    expect(launched).toBe(true);

    drafter.car.nitro = 0;
    drafter.car.boosting = false;
    park(leader, [40, -400], 0);
    leader.car.vx = 5;
    park(drafter, [35.7, -400], 0);
    drafter.car.vx = 30;
    const ramEvents = sim.step();
    const poach = ofKind(ramEvents, "poach");
    expect(poach).toHaveLength(1);
    expect(poach[0]?.net).toBe(drafter.net);
    expect(poach[0]?.victim).toBe(leader.net);
  });
});
