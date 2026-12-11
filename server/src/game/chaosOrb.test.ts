import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHAOS_ORB_CONFIG,
  CHAOS_ORB_KINDS,
  INTEREST_RADIUS,
  hasEffect,
  resolveChaosPedestal,
  type ChaosOrbKind,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { createCityRuntime } from "./simulation.ts";
import { buildTestCity, buildTestRuntime, seededRandom } from "../test/fixtures.ts";
import { carrying, deliver, join, ofKind, park, run, setup } from "../test/simulation.ts";
import { ChaosOrbDirector } from "./chaosOrb.ts";

function fakeCity(landmarks: string[], dropoffs: (Vec2 | null)[]) {
  return {
    id: "london" as const,
    data: {
      landmarks: landmarks.map((id, idx) => ({
        id,
        name: id,
        position: [idx * 100, 0] as Vec2,
      })),
    } satisfies Pick<CityData, "landmarks">,
    dropoffs,
    hotspots: landmarks,
  };
}

describe("ChaosOrbDirector", () => {
  it("runs a 10 s telegraph, goes live for 15 s, despawns if unclaimed, and avoids repeats", () => {
    const city = fakeCity(
      ["trafalgar-square", "piccadilly-circus", "parliament-square"],
      [
        [100, 0],
        [200, 0],
        [300, 0],
      ],
    );
    const director = new ChaosOrbDirector(city, seededRandom(7));

    expect(director.view(CHAOS_ORB_CONFIG.firstSpawnAtSeconds - 1)).toBeNull();
    director.step(CHAOS_ORB_CONFIG.firstSpawnAtSeconds);

    const first = director.view(CHAOS_ORB_CONFIG.firstSpawnAtSeconds);
    expect(first).toMatchObject({ phase: "telegraph" });
    expect(director.step(CHAOS_ORB_CONFIG.firstSpawnAtSeconds + 9.9)).toBeNull();

    const spawnAt = CHAOS_ORB_CONFIG.firstSpawnAtSeconds + CHAOS_ORB_CONFIG.telegraphSeconds;
    expect(director.step(spawnAt)).toEqual({
      kind: "spawned",
      orb: first!.kind,
      landmark: first!.landmark,
    });
    expect(director.view(spawnAt)).toMatchObject({ phase: "active" });

    // Despawns after liveSeconds if unclaimed
    expect(director.step(spawnAt + CHAOS_ORB_CONFIG.liveSeconds - 0.1)).toBeNull();
    director.step(spawnAt + CHAOS_ORB_CONFIG.liveSeconds);
    expect(director.view(spawnAt + CHAOS_ORB_CONFIG.liveSeconds)).toBeNull();

    // Next spawn waits for intervalSeconds and never repeats landmark or kind
    const nextSpawnAt = spawnAt + CHAOS_ORB_CONFIG.liveSeconds + CHAOS_ORB_CONFIG.intervalSeconds;
    director.step(nextSpawnAt);
    const second = director.view(nextSpawnAt);
    expect(second).toMatchObject({ phase: "telegraph" });
    expect(second!.landmark).not.toBe(first!.landmark);
    expect(second!.kind).not.toBe(first!.kind);
  });

  it("respects botsCanClaim flag and enforces 3s wind-up before starting", () => {
    const city = fakeCity(["trafalgar-square"], [[50, 0]]);
    const liveAt = CHAOS_ORB_CONFIG.firstSpawnAtSeconds + CHAOS_ORB_CONFIG.telegraphSeconds;

    // botsCanClaim: false -> bots blocked
    const noBots = new ChaosOrbDirector(city, () => 0, { botsCanClaim: false });
    noBots.step(CHAOS_ORB_CONFIG.firstSpawnAtSeconds);
    noBots.step(liveAt);
    expect(
      noBots.tryClaim(
        { net: 1, bot: true, onShift: true, parked: false, x: 50, y: 0, name: "Bot" },
        liveAt,
      ),
    ).toBeNull();
    expect(
      noBots.tryClaim(
        { net: 2, bot: false, onShift: false, parked: false, x: 50, y: 0, name: "OffShift" },
        liveAt,
      ),
    ).toBeNull();

    const claim = noBots.tryClaim(
      { net: 3, bot: false, onShift: true, parked: false, x: 52, y: 0, name: "Ada" },
      liveAt,
    );
    expect(claim).toMatchObject({
      bounty: CHAOS_ORB_CONFIG.claimBounty,
      windup: CHAOS_ORB_CONFIG.windupSeconds,
    });
    expect(noBots.view(liveAt + 1)).toMatchObject({
      phase: "windup",
      claimerNet: 3,
      claimerName: "Ada",
    });
    expect(noBots.runningEffect()).toBeNull();

    const started = noBots.step(liveAt + CHAOS_ORB_CONFIG.windupSeconds);
    expect(started).toMatchObject({ kind: "started", claimerNet: 3 });
    expect(noBots.runningEffect()).toMatchObject({ claimerNet: 3 });

    // default botsCanClaim: true -> AI cabs can claim
    const withBots = new ChaosOrbDirector(city, () => 0);
    withBots.step(CHAOS_ORB_CONFIG.firstSpawnAtSeconds);
    withBots.step(liveAt);
    expect(
      withBots.tryClaim(
        { net: 9, bot: true, onShift: true, parked: false, x: 50, y: 0, name: "Bot" },
        liveAt,
      ),
    ).toMatchObject({ bounty: CHAOS_ORB_CONFIG.claimBounty });
  });

  it("follows an explicit 2-orb wave schedule and resets cleanly for wave 2", () => {
    const city = fakeCity(
      ["trafalgar-square", "piccadilly-circus", "parliament-square"],
      [
        [100, 0],
        [200, 0],
        [300, 0],
      ],
    );
    const director = new ChaosOrbDirector(city, seededRandom(11), {
      scheduleSeconds: [
        CHAOS_ORB_CONFIG.firstSpawnAtSeconds,
        CHAOS_ORB_CONFIG.secondSpawnAtSeconds,
      ],
    });
    expect(director.view(29)).toBeNull();
    director.step(30);
    expect(director.isBusy()).toBe(true);
    expect(director.view(30)?.phase).toBe("telegraph");

    // Orb #1 lives 10s telegraph + 15s live -> despawns at 55s
    director.step(40);
    director.step(55);
    expect(director.isBusy()).toBe(false);

    // Silent through the 2:00 live event window until 135s (0:45 remaining)
    director.step(134);
    expect(director.isBusy()).toBe(false);
    director.step(135);
    expect(director.view(135)?.phase).toBe("telegraph");

    // No 3rd orb in the same wave
    director.step(145);
    director.step(160);
    director.step(200);
    expect(director.isBusy()).toBe(false);

    // Wave 2 reset restores the 30s / 135s schedule relative to reset time
    director.reset(200);
    director.step(229);
    expect(director.isBusy()).toBe(false);
    director.step(230);
    expect(director.view(230)?.phase).toBe("telegraph");
  });
});

describe("Chaos Orbs in Simulation", () => {
  function setupWithOrb(kind: ChaosOrbKind, city = buildTestRuntime()) {
    const kindIdx = CHAOS_ORB_KINDS.indexOf(kind);
    const fallback = seededRandom(7);
    let override: number[] = [];
    const rand = () => (override.length > 0 ? override.shift()! : fallback());
    const { sim } = setup({ city, botTarget: 0, random: rand });
    const host = join(sim, "host", { bot: false, name: "Host" });
    const rival = join(sim, "rival", { bot: false, name: "Rival" });

    // Advance just before spawn trigger, then force next two RNG draws (pedestal + orb kind)
    run(sim, CHAOS_ORB_CONFIG.firstSpawnAtSeconds - 0.1);
    override = [0, (kindIdx + 0.5) / CHAOS_ORB_KINDS.length];
    run(sim, 0.2);
    override = [];

    expect(sim.activeChaosOrb()?.phase).toBe("telegraph");
    const spawnEvents = run(sim, CHAOS_ORB_CONFIG.telegraphSeconds);
    const orb = sim.activeChaosOrb()!;
    expect(orb.phase).toBe("active");
    expect(orb.kind).toBe(kind);
    expect(ofKind(spawnEvents, "chaosOrbSpawned")).toEqual([
      { kind: "chaosOrbSpawned", orb: kind, landmark: orb.landmark },
    ]);

    const pedestal = resolveChaosPedestal(city, orb.landmark)!;
    return { sim, host, rival, spot: pedestal.position, pedestal, orb };
  }

  it("credits bounty + nitro immediately and gives Pinball Bomb Giant Cab to claimer only", () => {
    const { sim, host, rival, spot } = setupWithOrb("pinballBomb");
    host.car.nitro = 0.2;
    const beforeMoney = host.money;
    park(host, spot);
    const claimEvents = sim.step();

    expect(host.money).toBe(beforeMoney + CHAOS_ORB_CONFIG.claimBounty);
    expect(host.car.nitro).toBe(1);
    expect(ofKind(claimEvents, "chaosOrbClaimed")).toHaveLength(1);
    expect(sim.activeChaosOrb()?.phase).toBe("windup");
    expect(hasEffect(rival.effects, "pinball")).toBe(false);

    const startEvents = run(sim, CHAOS_ORB_CONFIG.windupSeconds);
    expect(ofKind(startEvents, "chaosOrbStarted")).toHaveLength(1);
    expect(hasEffect(host.effects, "kaiju")).toBe(true);
    expect(hasEffect(host.effects, "juggernaut")).toBe(false);
    expect(hasEffect(host.effects, "pinball")).toBe(false);
    expect(hasEffect(rival.effects, "pinball")).toBe(true);
    carrying(sim, host);
    expect(sim.carView(host).immune).toBe(true);
  });

  it("combines dense and runaway traffic with Siren Plow during Rush Hour and resets on end", () => {
    const { sim, host, spot } = setupWithOrb("rushHour");
    park(host, spot);
    const baseTraffic = sim.traffic.cars.length;
    const nearCountBefore = sim.traffic.cars.filter(
      (c) => Math.hypot(c.state.x - host.car.x, c.state.y - host.car.y) <= INTEREST_RADIUS,
    ).length;
    expect(baseTraffic).toBeGreaterThan(0);

    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "sirenPlow")).toBe(true);
    expect(sim.traffic.cars.length).toBeGreaterThan(baseTraffic);
    const nearCountDuring = sim.traffic.cars.filter(
      (c) => Math.hypot(c.state.x - host.car.x, c.state.y - host.car.y) <= INTEREST_RADIUS,
    ).length;
    expect(nearCountDuring).toBeGreaterThan(nearCountBefore);

    run(sim, 1.5);
    const maxRunawaySpeed = Math.max(...sim.traffic.cars.map((c) => c.speed));
    expect(maxRunawaySpeed).toBeGreaterThan(15);

    run(sim, 13);
    expect(sim.activeChaosOrb()).toBeNull();
    expect(sim.traffic.cars.length).toBe(baseTraffic);
    run(sim, 2);
    const maxNormalSpeed = Math.max(...sim.traffic.cars.map((c) => c.speed));
    expect(maxNormalSpeed).toBeLessThanOrEqual(14.5);
  });

  it("applies soapy physics to rivals only and awards 2x fare payout to claimer during Soap Storm", () => {
    const { sim, host, rival, spot } = setupWithOrb("soapStorm");
    park(host, spot);
    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "soapy")).toBe(false);
    expect(hasEffect(rival.effects, "soapy")).toBe(true);

    carrying(sim, host);
    const dropEvents = deliver(sim, host);
    const dropoff = ofKind(dropEvents, "dropoff")[0]!;

    // Compare against same fare settled cleanly without Soap Storm
    run(sim, 13);
    expect(sim.activeChaosOrb()).toBeNull();
    carrying(sim, host);
    const baseDrop = ofKind(deliver(sim, host), "dropoff")[0]!;
    expect(dropoff.earned).toBeGreaterThan(baseDrop.earned * 1.8);
  });

  it("gives rivals lowGrav and keeps claimer grounded with nitro during Low-Grav Quake", () => {
    const { sim, host, rival, spot } = setupWithOrb("earthquake");
    host.car.nitro = 0.2;
    rival.car.airborne = false;
    host.car.airborne = false;
    park(host, spot);
    sim.step();
    const events = run(sim, CHAOS_ORB_CONFIG.windupSeconds + 0.1);

    expect(ofKind(events, "quakeTremor").length).toBeGreaterThanOrEqual(1);
    expect(hasEffect(host.effects, "lowGrav")).toBe(false);
    expect(hasEffect(rival.effects, "lowGrav")).toBe(true);
    expect(host.car.airborne).toBe(false);
    expect(rival.car.airborne).toBe(false);
    expect(host.car.nitro).toBe(1);
    expect(sim.traffic.cars.some((c) => c.knock !== null)).toBe(true);
  });

  it("applies hyperGrip with traffic phasing to claimer and hyper to rivals during Hyper London", () => {
    const { sim, host, rival, spot } = setupWithOrb("hyperLondon");
    park(host, spot);
    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "hyperGrip")).toBe(true);
    expect(hasEffect(rival.effects, "hyper")).toBe(true);

    const trafficCar = sim.traffic.cars[0]!;
    trafficCar.knock = null;
    park(host, [trafficCar.state.x - 1, trafficCar.state.y], 0);
    host.car.vx = 25;
    sim.step();
    expect(trafficCar.knock).toBeNull();
  });

  it("lets bots race and claim orbs when chaosOrbBots is true and blocks them when false", () => {
    const { sim: blockedSim } = setup({ botTarget: 1, chaosOrbBots: false });
    const bot = [...blockedSim.cabs()].find((c) => c.profile.bot)!;
    const { sim: openSim } = setup({ botTarget: 1, chaosOrbBots: true });
    const openBot = [...openSim.cabs()].find((c) => c.profile.bot)!;

    for (const s of [blockedSim, openSim]) {
      s.devPower(
        (s === blockedSim ? bot : openBot).profile.id,
        "spawnOrb",
        undefined,
        "pinballBomb",
      );
    }
    // Wait — devPower needs cab.onShift which bots get in step(); run 1 step first
    blockedSim.step();
    openSim.step();
    const bLandmark = blockedSim.devPower(bot.profile.id, "spawnOrb", undefined, "pinballBomb");
    const oLandmark = openSim.devPower(openBot.profile.id, "spawnOrb", undefined, "pinballBomb");
    expect(bLandmark).toBe(true);
    expect(oLandmark).toBe(true);

    const city = buildTestRuntime();
    const blockedPedestal = resolveChaosPedestal(city, blockedSim.activeChaosOrb()!.landmark)!;
    const openPedestal = resolveChaosPedestal(city, openSim.activeChaosOrb()!.landmark)!;
    park(bot, blockedPedestal.position);
    park(openBot, openPedestal.position);
    if (blockedPedestal.height !== undefined) bot.car.z = blockedPedestal.height + 3.2;
    if (openPedestal.height !== undefined) openBot.car.z = openPedestal.height + 3.2;

    blockedSim.step();
    openSim.step();
    expect(blockedSim.activeChaosOrb()?.phase).toBe("active");
    expect(openSim.activeChaosOrb()?.phase).toBe("windup");
    expect(openSim.activeChaosOrb()?.claimerNet).toBe(openBot.net);
  });

  it("places London Chaos Orbs at Jubilee Jump Bridge, National Gallery Plaza, and Big Ben Park", () => {
    const londonPath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../shared/data/london.json",
    );
    const londonData = JSON.parse(readFileSync(londonPath, "utf8")) as Pick<CityData, "landmarks">;
    const byId = (id: string) => {
      const idx = londonData.landmarks.findIndex((entry) => entry.id === id);
      expect(idx).toBeGreaterThanOrEqual(0);
      return resolveChaosPedestal({ id: "london", data: londonData }, idx)!;
    };

    const bridge = byId("london-eye");
    expect(bridge).toMatchObject({
      name: "Jubilee Jump Bridge",
      position: [334.5, -195.9],
      height: 31.2,
      airborne: true,
    });
    expect(byId("national-gallery")).toMatchObject({
      name: "National Gallery Plaza",
      position: [-155.0, 268.0],
    });
    expect(byId("big-ben")).toMatchObject({
      name: "Big Ben Park",
      position: [56.6, -608.9],
    });
  });

  it("requires airborne jump altitude for Jubilee Jump Bridge and skips bot raceTarget", () => {
    const airborneCity = createCityRuntime("london", {
      ...buildTestCity(),
      landmarks: [{ id: "london-eye", name: "London Eye", position: [300, -190] }],
    });
    const { sim, host, spot, pedestal } = setupWithOrb("pinballBomb", airborneCity);
    expect(pedestal.airborne).toBe(true);

    // River-level cab under the gap cannot claim it
    park(host, spot);
    host.car.z = 16.7;
    sim.step();
    expect(sim.activeChaosOrb()?.phase).toBe("active");

    // Jumping cab through the mid-air orb claims it
    host.car.z = 34.4;
    sim.step();
    expect(sim.activeChaosOrb()?.phase).toBe("windup");

    // ChaosOrbDirector.raceTarget returns null while airborne so bots avoid the Thames
    const director = new ChaosOrbDirector(airborneCity, () => 0);
    const liveAt = CHAOS_ORB_CONFIG.firstSpawnAtSeconds + CHAOS_ORB_CONFIG.telegraphSeconds;
    director.step(CHAOS_ORB_CONFIG.firstSpawnAtSeconds);
    director.step(liveAt);
    expect(director.raceTarget(liveAt)).toBeNull();
  });

  it("supports immediate spawnOrb and triggerOrb dev commands", () => {
    const { sim, host, rival } = setupWithOrb("hyperLondon");
    sim.devPower(host.profile.id, "clear");
    expect(sim.activeChaosOrb()).toBeNull();

    expect(sim.devPower(host.profile.id, "spawnOrb", undefined, "hyperLondon")).toBe(true);
    expect(sim.activeChaosOrb()).toMatchObject({ kind: "hyperLondon", phase: "active" });

    expect(sim.devPower(host.profile.id, "triggerOrb", undefined, "pinballBomb")).toBe(true);
    expect(sim.activeChaosOrb()).toMatchObject({
      kind: "pinballBomb",
      phase: "windup",
      claimerNet: host.net,
    });
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);
    expect(hasEffect(host.effects, "kaiju")).toBe(true);
    expect(hasEffect(rival.effects, "pinball")).toBe(true);
  });

  it("uses custom city.orbSpawns overrides for pedestals and airborne claim height", () => {
    const customCityData: CityData = {
      ...buildTestCity(),
      orbSpawns: [
        {
          editorId: "orb-custom-1",
          name: "Sky Tower",
          position: [80, 10],
          height: 15,
          claimRadius: 7,
          airborne: true,
        },
      ],
    };
    const pedestal = resolveChaosPedestal({ id: "london", data: customCityData }, 0);
    expect(pedestal).toEqual({
      landmark: 0,
      name: "Sky Tower",
      position: [80, 10],
      height: 15,
      claimRadius: 7,
      airborne: true,
    });

    const director = new ChaosOrbDirector(
      { id: "london", data: customCityData, dropoffs: [] },
      () => 0,
    );
    expect(director.pedestalCount).toBe(1);
    const spawned = director.forceSpawn("pinballBomb", 0);
    expect(spawned?.landmark).toBe(0);

    // Too low at ground level when height is 15 (+ 3.2 orb center lift = 18.2)
    expect(
      director.tryClaim(
        { net: 1, bot: false, onShift: true, parked: false, x: 80, y: 10, z: 0, name: "P1" },
        1,
      ),
    ).toBeNull();

    // At jump height it claims cleanly
    expect(
      director.tryClaim(
        { net: 1, bot: false, onShift: true, parked: false, x: 80, y: 10, z: 18, name: "P1" },
        1,
      ),
    ).not.toBeNull();
  });
});
