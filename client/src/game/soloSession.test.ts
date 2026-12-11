import { describe, expect, it } from "vitest";
import {
  CARS,
  CUSTOMERS,
  CollisionWorld,
  DRIFT_STOP_SPEED,
  IDLE_INPUT,
  INTEREST_RADIUS,
  ITEMS,
  PICKUP_RADIUS,
  RoadGraph,
  TICK_DT,
  TIPS,
  type CityData,
  type Landmark,
  type Vec2,
} from "@taxiworld/shared";
import type { TrafficPose } from "../render/trafficPoses.ts";
import {
  ROOKIE_SHIFT_SECONDS,
  SOLO_BOT_COUNT,
  SOLO_SHIFT_SECONDS,
  SoloSession,
} from "./soloSession.ts";

function buildTestCity(over: Partial<CityData> = {}): CityData {
  const xs = [-240, -120, 0, 120, 240];
  const ys = [-240, -120, 0, 120, 240];
  const roads = [
    ...ys.map((y) => ({
      kind: (y === 0 ? "major" : "minor") as "major" | "minor",
      width: y === 0 ? 10 : 8,
      bridge: false,
      points: xs.map((x): Vec2 => [x, y]),
    })),
    ...xs.map((x) => ({
      kind: (x === 0 ? "major" : "minor") as "major" | "minor",
      width: x === 0 ? 10 : 8,
      bridge: false,
      points: ys.map((y): Vec2 => [x, y]),
    })),
  ];
  const landmarks: Landmark[] = [
    { id: "big-ben", name: "Big Ben", position: [200, 0] },
    { id: "trafalgar", name: "Trafalgar Sq", position: [-180, 0] },
    { id: "soho-sq", name: "Soho Sq", position: [0, 180] },
  ];
  return {
    id: "london",
    name: "Westminster",
    attribution: "",
    origin: { lat: 51.5, lon: -0.13 },
    bounds: { minX: -260, minY: -260, maxX: 260, maxY: 260 },
    roads,
    buildings: [],
    areas: [],
    landmarks,
    spawnPoints: [
      [0, 0],
      [180, 120],
      [-120, -120],
    ],
    terrain: { cellSize: 1, cols: 1, rows: 1, minX: 0, minY: 0, waterLevel: -1, heights: "AAA=" },
    props: [],
    perimeter: [],
    adSlots: [],
    ...over,
  };
}

function createSession(mode: "rookie" | "solo", over: Partial<CityData> = {}): SoloSession {
  const city = buildTestCity(over);
  const world = new CollisionWorld(city);
  const graph = new RoadGraph(
    city.roads,
    (x, y, radius) => world.isBlocked(x, y, radius) || world.isInWater(x, y),
  );
  let seed = 1337;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  return new SoloSession(city, world, graph, CARS.cabbie, mode, random);
}

describe("SoloSession", () => {
  it("starts rookie mode at 45s with a ~36m scripted Golden First Fare ahead and pickup prompt", () => {
    const session = createSession("rookie");
    expect(session.timeLeft).toBe(ROOKIE_SHIFT_SECONDS);
    expect(ROOKIE_SHIFT_SECONDS).toBe(45);
    expect(session.coins).toBe(0);
    expect(session.currentPrompt).toBe("pickup");

    const golden = session
      .customerViews()
      .find((c) => Math.abs(Math.hypot(c.x - session.car.x, c.y - session.car.y) - 36) <= 1);
    expect(golden).toBeDefined();
    expect(golden!.id).toBe(1);
    const dirX = Math.cos(session.car.heading);
    const dirY = Math.sin(session.car.heading);
    const dot = (golden!.x - session.car.x) * dirX + (golden!.y - session.car.y) * dirY;
    expect(dot).toBeGreaterThan(34);
  });

  it("walks through pickup -> nitro -> dropoff -> null prompt lifecycle without ever awarding coins", () => {
    const session = createSession("rookie");
    const firstCustomer = session.customerViews().find((c) => c.id === 1)!;

    // Drive up and stop inside the Golden First Fare ring
    session.car.x = firstCustomer.x - 1;
    session.car.y = firstCustomer.y;
    session.car.vx = 0;
    session.car.vy = 0;

    const pickupEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(pickupEvents).toContainEqual(
      expect.objectContaining({
        kind: "pickup",
        customerId: firstCustomer.id,
        golden: true,
      }),
    );
    expect(session.fare).not.toBeNull();
    expect(session.currentPrompt).toBe("nitro");

    // Activating nitro clears the nitro cue when still far from drop-off
    session.car.vx = 10;
    session.step({ throttle: 1, steer: 0, handbrake: false, nitro: true }, false, 0.1);
    expect(session.car.boosting).toBe(true);
    expect(session.currentPrompt).toBeNull();

    // Entering within 65m of destination surfaces the dropoff prompt
    const [destX, destY] = session.fare!.destination;
    session.car.x = destX - 40;
    session.car.y = destY;
    session.step(IDLE_INPUT, false, 0.1);
    expect(session.currentPrompt).toBe("dropoff");

    // Stopping inside dropoff radius completes the fare cleanly and keeps coins at 0
    session.car.x = destX;
    session.car.y = destY;
    session.car.vx = 0;
    session.car.vy = 0;
    const dropoffEvents = session.step(IDLE_INPUT, false, 0.1);
    expect(dropoffEvents).toContainEqual(
      expect.objectContaining({ kind: "dropoff", golden: true }),
    );
    expect(session.goldenFareDone).toBe(true);
    expect(session.currentPrompt).toBeNull();
    expect(session.fares).toBe(1);
    expect(session.money).toBeGreaterThan(0);
    expect(session.coins).toBe(0);
  });

  it("only picks up within radius at or below DRIFT_STOP_SPEED and awards drift tips while carrying", () => {
    const session = createSession("rookie");
    const customer = session.customerViews().find((c) => c.id === 1)!;

    // Too fast inside radius: no pickup
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = DRIFT_STOP_SPEED + 4;
    session.car.vy = 0;
    expect(session.step(IDLE_INPUT, false, 1 / 30).some((e) => e.kind === "pickup")).toBe(false);
    expect(PICKUP_RADIUS).toBeGreaterThan(0);

    // Slowed down: pickup succeeds
    session.car.vx = 0;
    session.car.vy = 0;
    expect(session.step(IDLE_INPUT, false, 1 / 30).some((e) => e.kind === "pickup")).toBe(true);

    // Sustained drift while moving forward triggers a drift tip & raises combo
    session.car.heading = 0;
    const tipEvents: string[] = [];
    for (let i = 0; i < Math.ceil((TIPS.drift.minSeconds + 0.5) / 0.05); i++) {
      session.car.heading = 0;
      session.car.vx = 20;
      session.car.vy = 10;
      for (const ev of session.step(
        { throttle: 1, steer: 1, handbrake: true, nitro: false },
        false,
        0.05,
      )) {
        if (ev.kind === "tip") tipEvents.push(ev.reason);
      }
    }
    expect(tipEvents).toContain("drift");
    expect(session.fare!.tips).toBeGreaterThan(0);
  });

  it("spawns 6 friendly ambient AI bots that never poach the player's fare or customers", () => {
    const session = createSession("solo");
    expect(session.timeLeft).toBe(SOLO_SHIFT_SECONDS);
    expect(SOLO_SHIFT_SECONDS).toBe(90);
    expect(session.currentPrompt).toBeNull();
    expect(session.bots).toHaveLength(SOLO_BOT_COUNT);
    expect(SOLO_BOT_COUNT).toBe(6);

    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, 0.05);
    expect(session.fare).not.toBeNull();

    // Place a bot overlapping our cab; ambient traffic never steals fares
    const customerCount = session.customerViews().length;
    expect(customerCount).toBeGreaterThanOrEqual(6);
    const bot = session.bots[0]!;
    bot.state.x = session.car.x;
    bot.state.y = session.car.y;
    for (let i = 0; i < 30; i++) {
      session.step(IDLE_INPUT, false, 0.05);
    }
    expect(session.fare).not.toBeNull();
    expect(session.customerViews().length).toBe(customerCount);
  });

  it("ends immediately at zero even with a fare aboard, and stretches the final 5 displayed seconds to 7.0 real seconds", () => {
    const session = createSession("rookie");
    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, 0.05);
    expect(session.fare).not.toBeNull();

    // Final 5 displayed seconds take 7.0 real seconds (still on shift after 6.0 real seconds)
    session.timeLeft = 5;
    for (let i = 0; i < 60; i++) session.step(IDLE_INPUT, false, 0.1);
    expect(session.finished).toBe(false);
    expect(session.timeLeft).toBeGreaterThan(0);

    // Remaining ~1.0 real second finishes the shift immediately despite the active fare
    let endEvents: ReturnType<SoloSession["step"]> = [];
    for (let i = 0; i < 12 && !session.finished; i++) {
      endEvents = session.step(IDLE_INPUT, false, 0.1);
    }
    expect(session.finished).toBe(true);
    expect(endEvents).toContainEqual({
      kind: "shiftOver",
      result: expect.objectContaining({
        mode: "rookie",
        coins: 0,
      }),
    });
  });

  it("vault launches the cab and slams nearby bots away on landing", () => {
    const session = createSession("solo");
    session.item = "vault";
    session.car.x = 0;
    session.car.y = 0;
    session.car.heading = 0;
    session.car.vx = 10;
    session.car.vy = 0;

    const launchEvents = session.step(IDLE_INPUT, true, 1 / 30);
    expect(launchEvents).toContainEqual({ kind: "itemUsed", item: "vault" });
    expect(session.car.airborne).toBe(true);
    expect(session.car.z).toBeGreaterThan(0);

    // Step until the cab descends close to landing, then place a bot right under it
    while (session.car.vz > 0 || session.car.z > 1.5) {
      session.step(IDLE_INPUT, false, 1 / 30);
    }
    const bot = session.bots[0]!;
    bot.state.x = session.car.x + 4;
    bot.state.y = session.car.y;
    bot.state.vx = 0;
    bot.state.vy = 0;

    let slamCheck = 0;
    while (session.car.airborne && slamCheck++ < 30) {
      session.step(IDLE_INPUT, false, 1 / 30);
    }
    expect(session.car.airborne).toBe(false);
    expect(bot.state.vx).toBeGreaterThan(ITEMS.vault.slamFling * 0.5);
  });

  it("pinball refills nitro when bouncing off walls", () => {
    const session = createSession("solo", {
      buildings: [
        {
          base: 0,
          height: 10,
          footprint: [
            [18, -20],
            [28, -20],
            [28, 20],
            [18, 20],
          ],
        },
      ],
    });
    session.effects.push({ kind: "pinball", remaining: 7 });
    session.car.x = 15;
    session.car.y = 0;
    session.car.heading = 0;
    session.car.vx = 30;
    session.car.vy = 0;
    session.car.nitro = 0.2;

    for (let i = 0; i < 6; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.car.nitro).toBeGreaterThan(0.2);
  });

  it("drops oilSlick and rocketSpring traps behind the cab and triggers them on bots", () => {
    const session = createSession("solo");
    session.car.x = 0;
    session.car.y = 0;
    session.car.heading = 0;
    session.item = "oilSlick";
    const placeEvents = session.step(IDLE_INPUT, true, 1 / 30);
    expect(placeEvents).toContainEqual(
      expect.objectContaining({ kind: "trapPlaced", trap: "oilSlick" }),
    );
    expect(session.trapViews()).toHaveLength(1);

    const bot = session.bots[0]!;
    const trap = session.trapViews()[0]!;
    const moneyBefore = session.money;
    bot.state.x = trap.x;
    bot.state.y = trap.y;
    const hitEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(hitEvents).toContainEqual(
      expect.objectContaining({ kind: "trapHit", trap: "oilSlick" }),
    );
    expect(bot.effects.some((e) => e.kind === "oily")).toBe(true);
    expect(bot.effects.some((e) => e.kind === "spin")).toBe(false);
    expect(session.money).toBe(moneyBefore + ITEMS.oilSlick.prankBonus);

    session.car.x = 40;
    session.car.y = 0;
    session.item = "rocketSpring";
    session.step(IDLE_INPUT, true, 1 / 30);
    session.car.x = 80;
    const spring = session.trapViews().find((t) => t.kind === "rocketSpring")!;
    bot.state.x = spring.x;
    bot.state.y = spring.y;
    bot.state.heading = 0;
    bot.state.vx = 10;
    bot.state.vy = 0;
    const springEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(springEvents).toContainEqual(
      expect.objectContaining({ kind: "trapHit", trap: "rocketSpring" }),
    );
    expect(bot.state.airborne).toBe(true);
    const forwardLaunch =
      bot.state.vx * Math.cos(bot.state.heading) + bot.state.vy * Math.sin(bot.state.heading);
    expect(forwardLaunch).toBeGreaterThanOrEqual(ITEMS.rocketSpring.forwardKick - 2);
    expect(bot.effects.some((e) => e.kind === "spin")).toBe(false);
  });

  it("superBumper punts bots in front 180° arc and rc ankle-bites bots into a spin", () => {
    const session = createSession("solo");
    const bot = session.bots[0]!;
    session.car.x = 0;
    session.car.y = 0;
    session.car.heading = 0;
    session.car.vx = 16;
    session.car.vy = 0;
    session.item = "superBumper";
    session.step(IDLE_INPUT, true, 1 / 30);

    session.car.x = 0;
    session.car.y = 0;
    session.car.vx = 16;
    bot.state.x = 3;
    bot.state.y = 0;
    bot.state.vx = 0;
    bot.state.vy = 0;
    const puntEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(puntEvents).toContainEqual(
      expect.objectContaining({ kind: "bumperPunt", victim: bot.net }),
    );
    expect(bot.state.vx).toBeGreaterThanOrEqual(ITEMS.superBumper.rivalPuntSpeed - 2);
    expect(bot.effects.some((e) => e.kind === "pinball")).toBe(true);

    // Clear effects and test Micro Cab ankle-biter
    session.effects.length = 0;
    bot.effects.length = 0;
    session.item = "rc";
    session.step(IDLE_INPUT, true, 1 / 30);
    session.car.x = 0;
    session.car.y = 0;
    session.car.vx = 14;
    bot.state.x = 2.4;
    bot.state.y = 0;
    bot.state.z = 0;
    bot.state.vz = 0;
    bot.state.airborne = false;
    const biteEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(biteEvents).toContainEqual(
      expect.objectContaining({ kind: "ankleBite", victim: bot.net }),
    );
    expect(bot.effects.some((e) => e.kind === "spin")).toBe(true);
  });

  it("midas awards live match cash and gold tips on prop smash", () => {
    const session = createSession("solo", {
      props: [{ kind: "bin", position: [12, 0], heading: 0 }],
    });
    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.fare).not.toBeNull();

    const moneyBefore = session.money;
    session.item = "midas";
    session.car.x = 8;
    session.car.y = 0;
    session.car.vx = 25;
    session.car.heading = 0;
    const midasEvents = session.step(IDLE_INPUT, true, 1 / 30);
    expect(midasEvents.some((e) => e.kind === "itemUsed")).toBe(true);
    const smashEvents = [];
    for (let i = 0; i < 6; i++) smashEvents.push(...session.step(IDLE_INPUT, false, 1 / 30));
    expect(smashEvents.some((e) => e.kind === "midasCash")).toBe(true);
    expect(session.money).toBeGreaterThanOrEqual(moneyBefore + ITEMS.midas.smashMoney);
    expect(session.fare!.tips).toBeGreaterThanOrEqual(TIPS.smash.amount + ITEMS.midas.goldTip);
  });

  it("tubeExpress dashes along roads toward dropoff and driftStorm doubles drift charge rate", () => {
    const session = createSession("solo");
    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, 1 / 30);
    const [destX, destY] = session.fare!.destination;
    const beforeDist = Math.hypot(destX - session.car.x, destY - session.car.y);

    session.item = "tubeExpress";
    const startEvents = session.step(IDLE_INPUT, true, 1 / 30);
    expect(startEvents.some((e) => e.kind === "tubeExpress")).toBe(true);
    for (let i = 0; i < 70; i++) session.step(IDLE_INPUT, false, 1 / 30);
    const afterDist = Math.hypot(destX - session.car.x, destY - session.car.y);
    expect(afterDist).toBeLessThan(beforeDist);

    // Activate driftStorm and check accelerated driftCharge
    session.item = "driftStorm";
    session.car.vx = 22;
    session.car.vy = 10;
    session.car.heading = 0;
    session.car.drifting = true;
    const dt = 1 / 30;
    session.step({ throttle: 1, steer: 1, handbrake: true, nitro: false }, true, dt);
    expect(session.car.driftCharge).toBeGreaterThan(dt * 1.4);
  });

  it("spawns moving AI traffic clear of rookie start and emits lift-only poses within radius", () => {
    const session = createSession("rookie");
    const golden = session.customerViews().find((c) => c.id === 1)!;
    expect(session.traffic.cars.length).toBeGreaterThan(0);

    for (const trafficCar of session.traffic.cars) {
      expect(
        Math.hypot(trafficCar.state.x - session.car.x, trafficCar.state.y - session.car.y),
      ).toBeGreaterThan(50);
      expect(
        Math.hypot(trafficCar.state.x - golden.x, trafficCar.state.y - golden.y),
      ).toBeGreaterThan(50);
    }

    const tracked = session.traffic.cars[0]!;
    const before = { x: tracked.state.x, y: tracked.state.y };
    for (let i = 0; i < 30; i++) session.step(IDLE_INPUT, false, TICK_DT);
    expect(Math.hypot(tracked.state.x - before.x, tracked.state.y - before.y)).toBeGreaterThan(1);

    const poses = new Map<number, TrafficPose>();
    const knocked = new Set<number>();
    session.fillTrafficPoses(poses, knocked);
    expect(poses.size).toBeGreaterThan(0);
    for (const [id, pose] of poses) {
      expect(Math.hypot(pose.x - session.car.x, pose.y - session.car.y)).toBeLessThanOrEqual(
        INTEREST_RADIUS + 1e-6,
      );
      expect(pose.z).toBe(0);
      expect(pose.deck).toBe(false);
      expect(knocked.has(id)).toBe(false);
    }
  });

  it("handles traffic collisions, juggernaut flings with smash tips, and vault slams", () => {
    const session = createSession("solo");
    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, TICK_DT);
    expect(session.fare).not.toBeNull();

    // Direct high-speed collision knocks the traffic car and marks it in fillTrafficPoses
    const hitTarget = session.traffic.cars[0]!;
    hitTarget.knock = null;
    session.car.x = hitTarget.state.x - 2.2;
    session.car.y = hitTarget.state.y;
    session.car.z = hitTarget.state.z;
    session.car.heading = 0;
    session.car.vx = 24;
    session.car.vy = 0;
    session.step(IDLE_INPUT, false, TICK_DT);
    expect(hitTarget.knock).not.toBeNull();
    session.step(IDLE_INPUT, false, TICK_DT);

    const poses = new Map<number, TrafficPose>();
    const knocked = new Set<number>();
    session.fillTrafficPoses(poses, knocked);
    expect(knocked.has(hitTarget.id)).toBe(true);
    expect(poses.get(hitTarget.id)!.z).toBeGreaterThan(0);

    // Juggernaut flings traffic and awards a smash tip while carrying
    const jugTarget = session.traffic.cars[1]!;
    jugTarget.knock = null;
    session.item = "juggernaut";
    session.car.x = jugTarget.state.x - 2.2;
    session.car.y = jugTarget.state.y;
    session.car.z = jugTarget.state.z;
    session.car.heading = 0;
    session.car.vx = 24;
    session.car.vy = 0;
    const tipsBefore = session.fare!.tips;
    session.step(IDLE_INPUT, true, TICK_DT);
    expect(jugTarget.knock).not.toBeNull();
    expect(session.fare!.tips).toBeGreaterThan(tipsBefore);

    // Vault landing flings nearby traffic outward
    const vaultTarget = session.traffic.cars[2]!;
    vaultTarget.knock = null;
    session.item = "vault";
    session.car.x = vaultTarget.state.x;
    session.car.y = vaultTarget.state.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.step(IDLE_INPUT, true, TICK_DT);
    while (session.car.vz > 0 || session.car.z > 1.5) {
      session.step(IDLE_INPUT, false, TICK_DT);
    }
    session.car.x = vaultTarget.state.x - 4;
    session.car.y = vaultTarget.state.y;
    session.car.vx = 0;
    session.car.vy = 0;
    let guard = 0;
    while (session.car.airborne && guard++ < 30) session.step(IDLE_INPUT, false, TICK_DT);
    expect(vaultTarget.knock).not.toBeNull();
    expect(Math.hypot(vaultTarget.state.vx, vaultTarget.state.vy)).toBeGreaterThan(
      ITEMS.vault.slamFling * 0.5,
    );
  });

  it("spawns Chaos Orbs unfenced and allows solo AI bots to claim them", () => {
    const session = createSession("solo");
    expect(session.devSpawnOrb("pinballBomb")).toBe(true);
    const orb = session.activeChaosOrb()!;
    expect(orb).toMatchObject({ kind: "pinballBomb", phase: "active" });

    // Place a solo AI bot on the pedestal and verify unfenced claim -> bot gets Giant Cab (kaiju), player gets pinball
    const bot = session.bots[0]!;
    const pos = session.dropoffs[orb.landmark]!;
    bot.state.x = pos[0];
    bot.state.y = pos[1];
    const claimEvents = session.step(IDLE_INPUT, false, 1 / 30);
    expect(claimEvents.some((e) => e.kind === "chaosOrbClaimed" && e.net === bot.net)).toBe(true);
    expect(session.activeChaosOrb()?.phase).toBe("windup");

    for (let i = 0; i < 100; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.effects.some((e) => e.kind === "pinball")).toBe(true);
    expect(bot.effects.some((e) => e.kind === "kaiju")).toBe(true);

    // Triggering directly on the player gives instant £75 bounty + full nitro
    const beforeMoney = session.money;
    session.car.nitro = 0.2;
    expect(session.devTriggerOrb("hyperLondon")).toBe(true);
    expect(session.money).toBe(beforeMoney + 75);
    expect(session.car.nitro).toBe(1);
    expect(session.activeChaosOrb()).toMatchObject({
      kind: "hyperLondon",
      phase: "windup",
      claimerNet: 0,
    });
    for (let i = 0; i < 100; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.effects.some((e) => e.kind === "hyperGrip")).toBe(true);
    expect(bot.effects.some((e) => e.kind === "hyper")).toBe(true);
  });

  it("runs Rush Hour (dense + runaway), Soap Storm, Low-Grav Quake, and Micro Cab common power in solo mode", () => {
    const session = createSession("solo");
    const baseTraffic = session.traffic.cars.length;

    expect(session.devTriggerOrb("rushHour")).toBe(true);
    for (let i = 0; i < 100; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.effects.some((e) => e.kind === "sirenPlow")).toBe(true);
    expect(session.traffic.cars.length).toBeGreaterThan(baseTraffic);
    for (let i = 0; i < 45; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(Math.max(...session.traffic.cars.map((c) => c.speed))).toBeGreaterThan(15);
    for (let i = 0; i < 400; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.activeChaosOrb()).toBeNull();
    expect(session.traffic.cars.length).toBe(baseTraffic);
    for (let i = 0; i < 60; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(Math.max(...session.traffic.cars.map((c) => c.speed))).toBeLessThanOrEqual(14.5);

    session.item = "rc";
    session.step(IDLE_INPUT, true, 1 / 30);
    expect(session.effects.some((e) => e.kind === "rc")).toBe(true);

    expect(session.devTriggerOrb("soapStorm")).toBe(true);
    for (let i = 0; i < 100; i++) session.step(IDLE_INPUT, false, 1 / 30);
    expect(session.effects.some((e) => e.kind === "soapy")).toBe(false);
    expect(session.bots.every((b) => b.effects.some((e) => e.kind === "soapy"))).toBe(true);

    expect(session.devTriggerOrb("earthquake")).toBe(true);
    const tremorEvents = [];
    for (let i = 0; i < 100; i++) {
      tremorEvents.push(...session.step(IDLE_INPUT, false, 1 / 30));
    }
    expect(tremorEvents.some((e) => e.kind === "quakeTremor")).toBe(true);
    expect(session.car.airborne).toBe(false);
    expect(session.bots.every((b) => b.effects.some((e) => e.kind === "lowGrav"))).toBe(true);
  });

  it("blocks pickups and hides waiting customers in the last 3 seconds", () => {
    const session = createSession("solo");
    const customer = session.customerViews()[0]!;
    session.timeLeft = CUSTOMERS.pickupCutoffSeconds;
    expect(session.customerViews()).toEqual([]);

    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    expect(session.step(IDLE_INPUT, false, TICK_DT).some((e) => e.kind === "pickup")).toBe(false);
    expect(session.fare).toBeNull();
  });

  it("picks a forward-facing and last-minute finishable destination >= 200 m in solo mode", () => {
    const session = createSession("solo", {
      bounds: { minX: -400, minY: -260, maxX: 900, maxY: 260 },
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          points: [
            [-360, 0],
            [0, 0],
            [40, 0],
            [300, 0],
            [800, 0],
          ],
        },
      ],
      landmarks: [
        { id: "behind", name: "Behind", position: [-300, 0] },
        { id: "tooFarAhead", name: "Too Far Ahead", position: [800, 0] },
        { id: "finishableAhead", name: "Finishable Ahead", position: [300, 0] },
        { id: "tooShortAhead", name: "Too Short Ahead", position: [160, 0] },
      ],
      spawnPoints: [[0, 0]],
    });
    const customer = session.customerViews()[0]!;
    session.car.x = customer.x;
    session.car.y = customer.y;
    session.car.vx = 0;
    session.car.vy = 0;
    session.car.heading = 0;
    session.timeLeft = 10;

    session.step(IDLE_INPUT, false, TICK_DT);
    expect(session.fare).not.toBeNull();
    expect(session.fare!.destinationIndex).toBe(2);
  });

  it("spawns on a main street even when minor-road spawn points come first", () => {
    const session = createSession("solo", {
      spawnPoints: [
        [180, 120],
        [-120, -120],
        [0, 0],
      ],
    });
    expect([session.car.x, session.car.y]).toEqual([0, 0]);
  });
});
