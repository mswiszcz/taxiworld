import {
  CHAOS_ORB_CONFIG,
  CHAOS_ORB_KINDS,
  INTEREST_RADIUS,
  hasEffect,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestRuntime, seededRandom } from "../test/fixtures.ts";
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
  it("runs a 10 s telegraph, goes live for 25 s, despawns if unclaimed, and avoids repeats", () => {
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

    // Despawns after 25s if unclaimed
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
});

describe("Chaos Orbs in Simulation", () => {
  function setupWithOrb(kind: (typeof CHAOS_ORB_KINDS)[number]) {
    const kindIdx = CHAOS_ORB_KINDS.indexOf(kind);
    const fallback = seededRandom(7);
    let override: number[] = [];
    const rand = () => (override.length > 0 ? override.shift()! : fallback());
    const { sim } = setup({ botTarget: 0, random: rand });
    const city = buildTestRuntime();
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

    const spot = city.dropoffs[orb.landmark]!;
    return { sim, host, rival, spot, orb };
  }

  it("credits bounty + nitro immediately and gives Pinball Bomb Heavy Grip to claimer only", () => {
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
    expect(hasEffect(host.effects, "juggernaut")).toBe(true);
    expect(hasEffect(host.effects, "pinball")).toBe(false);
    expect(hasEffect(rival.effects, "pinball")).toBe(true);
  });

  it("scales traffic up for Rush Hour near the player and restores it when finished", () => {
    const { sim, host, spot } = setupWithOrb("rushHour");
    park(host, spot);
    const baseTraffic = sim.traffic.cars.length;
    const nearCountBefore = sim.traffic.cars.filter(
      (c) => Math.hypot(c.state.x - host.car.x, c.state.y - host.car.y) <= INTEREST_RADIUS,
    ).length;
    expect(baseTraffic).toBeGreaterThan(0);

    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "juggernaut")).toBe(true);
    expect(sim.traffic.cars.length).toBeGreaterThan(baseTraffic);
    const nearCountDuring = sim.traffic.cars.filter(
      (c) => Math.hypot(c.state.x - host.car.x, c.state.y - host.car.y) <= INTEREST_RADIUS,
    ).length;
    expect(nearCountDuring).toBeGreaterThan(nearCountBefore);

    run(sim, 13);
    expect(sim.activeChaosOrb()).toBeNull();
    expect(sim.traffic.cars.length).toBe(baseTraffic);
  });

  it("grows claimer to Kaiju (poach-proof) and shrinks rivals to RC during Kaiju vs RC", () => {
    const { sim, host, rival, spot } = setupWithOrb("kaijuRc");
    park(host, spot);
    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "kaiju")).toBe(true);
    expect(hasEffect(rival.effects, "rc")).toBe(true);
    carrying(sim, host);
    expect(sim.carView(host).immune).toBe(true);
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

  it("surges traffic speed with Siren Plow during Runaway Traffic and resets on end", () => {
    const { sim, host, spot } = setupWithOrb("runawayTraffic");
    park(host, spot);
    sim.step();
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);

    expect(hasEffect(host.effects, "sirenPlow")).toBe(true);
    run(sim, 1.5);
    const maxRunawaySpeed = Math.max(...sim.traffic.cars.map((c) => c.speed));
    expect(maxRunawaySpeed).toBeGreaterThan(15);

    run(sim, 13);
    expect(sim.activeChaosOrb()).toBeNull();
    run(sim, 2);
    const maxNormalSpeed = Math.max(...sim.traffic.cars.map((c) => c.speed));
    expect(maxNormalSpeed).toBeLessThanOrEqual(14.5);
  });

  it("emits tremors that hop rivals & traffic while keeping claimer grounded with nitro during Earthquake", () => {
    const { sim, host, rival, spot } = setupWithOrb("earthquake");
    host.car.nitro = 0.2;
    rival.car.airborne = false;
    host.car.airborne = false;
    park(host, spot);
    sim.step();
    const events = run(sim, CHAOS_ORB_CONFIG.windupSeconds + 0.1);

    expect(ofKind(events, "quakeTremor").length).toBeGreaterThanOrEqual(1);
    expect(host.car.airborne).toBe(false);
    expect(host.car.nitro).toBe(1);
    expect(rival.car.airborne).toBe(true);
    expect(rival.car.vz).toBeGreaterThan(0);
    expect(sim.traffic.cars.some((c) => c.knock !== null)).toBe(true);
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
    park(bot, city.dropoffs[blockedSim.activeChaosOrb()!.landmark]!);
    park(openBot, city.dropoffs[openSim.activeChaosOrb()!.landmark]!);

    blockedSim.step();
    openSim.step();
    expect(blockedSim.activeChaosOrb()?.phase).toBe("active");
    expect(openSim.activeChaosOrb()?.phase).toBe("windup");
    expect(openSim.activeChaosOrb()?.claimerNet).toBe(openBot.net);
  });

  it("supports immediate spawnOrb and triggerOrb dev commands", () => {
    const { sim, host, rival } = setupWithOrb("londonFog");
    sim.devPower(host.profile.id, "clear");
    expect(sim.activeChaosOrb()).toBeNull();

    expect(sim.devPower(host.profile.id, "spawnOrb", undefined, "londonFog")).toBe(true);
    expect(sim.activeChaosOrb()).toMatchObject({ kind: "londonFog", phase: "active" });

    expect(sim.devPower(host.profile.id, "triggerOrb", undefined, "pinballBomb")).toBe(true);
    expect(sim.activeChaosOrb()).toMatchObject({
      kind: "pinballBomb",
      phase: "windup",
      claimerNet: host.net,
    });
    run(sim, CHAOS_ORB_CONFIG.windupSeconds);
    expect(hasEffect(host.effects, "juggernaut")).toBe(true);
    expect(hasEffect(rival.effects, "pinball")).toBe(true);
  });
});
