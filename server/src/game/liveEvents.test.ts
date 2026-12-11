import {
  CHAOS_ORB_CONFIG,
  GETAWAY_GADGETS,
  LIVE_EVENTS,
  LIVE_EVENT_CONFIG,
  POACH,
  hasEffect,
  hotPotatoJackpot,
  hotPotatoReunionBonus,
  resolvePolicePrecinct,
  scaleLiveEvent,
  tourHopOffPayout,
  type CityData,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, seededRandom } from "../test/fixtures.ts";
import { carrying, deliver, join, ofKind, park, run, setup } from "../test/simulation.ts";
import { LiveEventDirector } from "./liveEvents.ts";
import { createCityRuntime } from "./simulation.ts";
import { SnapshotFrame } from "./snapshots.ts";

function fakeCity(landmarks: string[], dropoffs: (Vec2 | null)[], busStops?: CityData["busStops"]) {
  return {
    data: {
      landmarks: landmarks.map((id, idx) => ({
        id,
        name: id,
        position: dropoffs[idx] ?? ([idx * 150, 0] as Vec2),
      })),
      ...(busStops && { busStops }),
    } satisfies Pick<CityData, "landmarks" | "busStops">,
    dropoffs,
    hotspots: landmarks,
  };
}

function ramCab(
  sim: ReturnType<typeof setup>["sim"],
  attacker: ReturnType<typeof join>,
  victim: ReturnType<typeof join>,
  speed = 18,
  nitro = 1,
) {
  let slot = 0;
  for (const cab of sim.cabs()) {
    if (cab !== attacker && cab !== victim && Math.hypot(cab.car.x, cab.car.y) < 30) {
      park(cab, [-300 + slot++ * 40, 400], 0);
    }
  }
  if (victim.fare) victim.fare.dropoffShieldUntil = -Infinity;
  park(victim, [0, 0], 0);
  park(attacker, [-4.3, 0], 0);
  attacker.car.vx = speed;
  attacker.car.nitro = nitro;
  attacker.car.boosting = true;
  attacker.boostAttackUntil = sim.now + POACH.boostGraceSeconds;
  return sim.step();
}

describe("LiveEventDirector", () => {
  it("staggers behind a busy Chaos Orb, telegraphs for 8s, runs 35s, and delays bot robber grabs", () => {
    const city = fakeCity(
      ["national-gallery", "bow-street-police-museum", "embankment"],
      [
        [0, 0],
        [300, 0],
        [750, 0],
      ],
    );
    const stops: Vec2[] = [
      [40, 0],
      [-40, 0],
      [0, 40],
      [0, -40],
    ];
    // Roll 0.35 -> museumHeist (25%..50% band in 100-weight table)
    const director = new LiveEventDirector(city, true, () => 0.35);

    expect(director.step(LIVE_EVENT_CONFIG.startAtSeconds - 1, false, stops)).toBeNull();
    // Soft-stagger while Chaos Orb #1 is still busy
    expect(director.step(LIVE_EVENT_CONFIG.startAtSeconds, true, stops)).toBeNull();
    expect(director.isBusy()).toBe(false);
    expect(director.step(LIVE_EVENT_CONFIG.startAtSeconds + 1, false, stops)).toBeNull();
    expect(director.isBusy()).toBe(false);

    const startAt = LIVE_EVENT_CONFIG.startAtSeconds + LIVE_EVENT_CONFIG.orbStaggerGapSeconds;
    expect(director.step(startAt, false, stops)).toBeNull();
    expect(director.view(startAt)).toMatchObject({
      kind: "museumHeist",
      phase: "telegraph",
      landmark: 0,
    });
    expect(director.precinctLandmark()).toBe(1);

    const liveAt = startAt + LIVE_EVENT_CONFIG.telegraphSeconds;
    expect(director.step(liveAt, false, stops)).toMatchObject({
      kind: "started",
      event: "museumHeist",
      landmark: 0,
      precinct: 1,
    });
    expect(director.sirens(liveAt)).toHaveLength(LIVE_EVENT_CONFIG.sirenCount);
    expect(
      director.botsCanGrabRobbers(liveAt + LIVE_EVENT_CONFIG.botRobberDelaySeconds - 0.1),
    ).toBe(false);
    expect(director.botsCanGrabRobbers(liveAt + LIVE_EVENT_CONFIG.botRobberDelaySeconds)).toBe(
      true,
    );

    // Keeps heist chase alive past 35s while fugitives remain, clearing remaining street sirens
    const endAt = liveAt + LIVE_EVENT_CONFIG.heistDurationSeconds;
    expect(director.step(endAt, false, stops, true)).toBeNull();
    expect(director.isBusy()).toBe(true);
    expect(director.sirens(endAt)).toHaveLength(0);

    // Ends cleanly once fugitives are gone
    expect(director.step(endAt + 1, false, stops, false)).toEqual({
      kind: "ended",
      event: "museumHeist",
    });
    expect(director.isBusy()).toBe(false);
  });

  it("stays silent when disabled and resolves Bow Street Police Museum for London heists", () => {
    const city = fakeCity(
      ["national-gallery", "bow-street-police-museum", "big-ben"],
      [
        [0, 0],
        [200, 0],
        [600, 0],
      ],
    );
    const disabled = new LiveEventDirector(city, false, seededRandom(1));
    disabled.step(LIVE_EVENT_CONFIG.startAtSeconds, false, []);
    expect(disabled.isBusy()).toBe(false);
    expect(resolvePolicePrecinct(city, 0)?.landmark).toBe(1);
  });

  it("rolls hotPotato on the 50-75% band, touristFlood on 75-100%, and scales 60-cab waves with multi-site refills & respawning sirens", () => {
    const totalWeight = Object.values(LIVE_EVENTS).reduce((sum, spec) => sum + spec.weight, 0);
    expect(totalWeight).toBe(100);

    // 60-cab Museum Heist scales to 4 spaced sites, 4 robbers/site (16 fugitives), 8 sirens, up to 20 Police Cabs
    const heistPlan = scaleLiveEvent("museumHeist", 60);
    expect(heistPlan).toMatchObject({
      siteCount: 4,
      countPerSite: 4,
      sirenCount: 8,
      maxPoliceCabs: 20,
    });

    const multiCity = fakeCity(
      [
        "national-gallery",
        "royal-academy",
        "two-temple-place",
        "victoria-memorial",
        "bow-street-police-museum",
        "big-ben",
        "trafalgar-square",
      ],
      [
        [0, 0],
        [600, 0],
        [0, 600],
        [600, 600],
        [300, 300],
        [1200, 0],
        [1200, 600],
      ],
      [
        { position: [50, 50], heading: 0, shelter: true },
        { position: [450, 50], heading: 0, shelter: true },
        { position: [850, 50], heading: 0, shelter: true },
        { position: [50, 450], heading: 0, shelter: true },
        { position: [450, 450], heading: 0, shelter: true },
        { position: [850, 450], heading: 0, shelter: true },
        { position: [1200, 300], heading: 0, shelter: true },
      ],
    );

    // Respawning Police Sirens capped at maxPoliceCabs
    const heistDir = new LiveEventDirector(multiCity, true, () => 0.35);
    const heistStart = heistDir.forceStart("museumHeist", 10, [], 60);
    expect(heistStart?.kind === "started" && heistStart.sites).toHaveLength(4);
    const ready0 = heistDir.sirens(10, 0);
    expect(ready0).toHaveLength(8);
    const first = ready0[0]!;
    const picked = heistDir.takeSirenNear(first.x, first.y, 10);
    expect(picked?.id).toBe(first.id);
    expect(heistDir.sirens(11, 1)).toHaveLength(7);
    // Respawns after sirenRespawnSeconds with fresh ID
    const respawned = heistDir.sirens(10 + LIVE_EVENT_CONFIG.sirenRespawnSeconds, 1);
    expect(respawned).toHaveLength(8);
    expect(respawned.some((s) => s.id === first.id)).toBe(false);
    // Hidden once activePoliceCount reaches maxPoliceCabs
    expect(heistDir.sirens(10 + LIVE_EVENT_CONFIG.sirenRespawnSeconds, 20)).toHaveLength(0);

    // VIP Gathering Wave-2 refill at +15s
    const vipDir = new LiveEventDirector(multiCity, true, () => 0.05);
    vipDir.forceStart("royalWedding", 10, [], 60);
    expect(
      vipDir.step(10 + LIVE_EVENT_CONFIG.vipRefillAfterSeconds - 0.5, false, [], false, 60),
    ).toBeNull();
    const vipRefill = vipDir.step(
      10 + LIVE_EVENT_CONFIG.vipRefillAfterSeconds,
      false,
      [],
      false,
      60,
    );
    expect(vipRefill?.kind).toBe("refill");

    // Hot Potato band (0.60) spawns 2 spaced sites & persists while carried
    const hpDir = new LiveEventDirector(multiCity, true, () => 0.6);
    hpDir.step(LIVE_EVENT_CONFIG.startAtSeconds, false, [[20, 0]], false, 60);
    expect(hpDir.view(LIVE_EVENT_CONFIG.startAtSeconds)).toMatchObject({
      kind: "hotPotato",
      phase: "telegraph",
    });
    const hpLiveAt = LIVE_EVENT_CONFIG.startAtSeconds + LIVE_EVENT_CONFIG.telegraphSeconds;
    const hpStart = hpDir.step(hpLiveAt, false, [[20, 0]], false, 60);
    expect(hpStart?.kind === "started" && hpStart.sites).toHaveLength(2);
    expect(
      hpDir.botsCanGrabHotPotato(hpLiveAt + LIVE_EVENT_CONFIG.botHotPotatoDelaySeconds - 0.1),
    ).toBe(false);
    expect(hpDir.botsCanGrabHotPotato(hpLiveAt + LIVE_EVENT_CONFIG.botHotPotatoDelaySeconds)).toBe(
      true,
    );
    const hpEndAt = hpLiveAt + LIVE_EVENT_CONFIG.hotPotatoDurationSeconds;
    expect(hpDir.step(hpEndAt, false, [[20, 0]], true, 60)).toBeNull();
    expect(hpDir.step(hpEndAt + 1, false, [[20, 0]], false, 60)).toEqual({
      kind: "ended",
      event: "hotPotato",
    });

    // Tourist Flood band (0.85) scales to 8 stops & 8 portals for 60 cabs, assigns per-site routes, refills every 4s, persists while tourBus active
    const floodPlan60 = scaleLiveEvent("touristFlood", 60);
    expect(floodPlan60).toMatchObject({
      siteCount: 8,
      busPortalCount: 8,
      tourHubCount: 8,
      countPerSite: LIVE_EVENT_CONFIG.touristsPerSite,
    });
    expect(tourHopOffPayout(3, 6)).toEqual({ earned: 48, crowdMult: 1.6 });
    expect(tourHopOffPayout(1, 1)).toEqual({ earned: 10, crowdMult: 1 });

    const tourDir = new LiveEventDirector(multiCity, true, () => 0.85);
    expect(tourDir.botTourBusCap(50)).toBe(LIVE_EVENT_CONFIG.botTourBusMax);
    tourDir.step(LIVE_EVENT_CONFIG.startAtSeconds, false, [], false, 60);
    expect(tourDir.view(LIVE_EVENT_CONFIG.startAtSeconds)?.kind).toBe("touristFlood");
    const tourLiveAt = LIVE_EVENT_CONFIG.startAtSeconds + LIVE_EVENT_CONFIG.telegraphSeconds;
    const tourStart = tourDir.step(tourLiveAt, false, [], false, 60);
    expect(tourStart?.kind).toBe("started");
    expect(tourDir.busPortals(tourLiveAt).length).toBeGreaterThanOrEqual(4);
    expect(tourDir.tourHubs().length).toBe(tourDir.sites().length);
    for (const site of tourDir.sites()) {
      const dests = tourDir.tourDestinationsForSite(site.landmark);
      expect(dests.length).toBeGreaterThanOrEqual(2);
      expect(dests).not.toContain(site.landmark);
    }
    const tourRefill1 = tourDir.step(
      tourLiveAt + LIVE_EVENT_CONFIG.touristRefillIntervalSeconds,
      false,
      [],
      false,
      60,
    );
    expect(tourRefill1?.kind).toBe("refill");
    const tourRefill2 = tourDir.step(
      tourLiveAt + LIVE_EVENT_CONFIG.touristRefillIntervalSeconds * 2,
      false,
      [],
      false,
      60,
    );
    expect(tourRefill2?.kind).toBe("refill");
    const tourEndAt = tourLiveAt + LIVE_EVENT_CONFIG.touristFloodDurationSeconds;
    expect(tourDir.step(tourEndAt, false, [], true, 60)).toBeNull();
    expect(tourDir.busPortals(tourEndAt)).toHaveLength(0);
    expect(tourDir.isBusy()).toBe(true);
    expect(tourDir.step(tourEndAt + 1, false, [], false, 60)).toEqual({
      kind: "ended",
      event: "touristFlood",
    });
  });
});

describe("Live Events in Simulation", () => {
  it("runs the 3:00 wave schedule: Orb #1 at 2:30, Live Event at 2:00, Orb #2 at 0:45", () => {
    const { sim } = setup();
    join(sim, "driver");

    // 2:30 remaining -> elapsed 30s: Chaos Orb #1 telegraphs
    run(sim, CHAOS_ORB_CONFIG.firstSpawnAtSeconds - 1);
    expect(sim.activeChaosOrb()).toBeNull();
    run(sim, 1.2);
    expect(sim.activeChaosOrb()?.phase).toBe("telegraph");

    // Orb #1 lives 10s telegraph + 15s live -> despawns at 55s
    run(sim, CHAOS_ORB_CONFIG.telegraphSeconds + CHAOS_ORB_CONFIG.liveSeconds);
    expect(sim.activeChaosOrb()).toBeNull();

    // 2:00 remaining -> elapsed 60s: Live Event telegraphs and goes active at 68s
    run(sim, 5);
    expect(sim.activeLiveEvent()?.phase).toBe("telegraph");
    const startEvents = run(sim, LIVE_EVENT_CONFIG.telegraphSeconds + 0.2);
    expect(ofKind(startEvents, "liveEventStarted")).toHaveLength(1);
    expect(sim.activeLiveEvent()?.phase).toBe("active");

    // 0:45 remaining -> elapsed 135s: Chaos Orb #2 telegraphs
    const toSecondOrb = CHAOS_ORB_CONFIG.secondSpawnAtSeconds - sim.now;
    run(sim, toSecondOrb - 1);
    expect(sim.activeChaosOrb()).toBeNull();
    run(sim, 1.5);
    expect(sim.activeChaosOrb()?.phase).toBe("telegraph");
  });

  it("spawns 5 event VIPs, allows priority empty-seat boarding, and reveals them to Shift-1 rookies", () => {
    const { sim } = setup();
    const rookie = join(sim, "rookie", { rep: 0 });
    const regularFare = carrying(sim, rookie);
    expect(rookie.fare?.role).toBeUndefined();

    expect(sim.forceLiveEvent("royalWedding")).toBe(true);
    const eventVips = sim.customers.all.filter((c) => c.role === "eventVip");
    expect(eventVips).toHaveLength(LIVE_EVENT_CONFIG.vipCount);

    // Shift-1 rookies see event VIPs in snapshots even though VIPs are tier-gated normally
    const vip = eventVips[0]!;
    park(rookie, [vip.position[0] + 12, vip.position[1]]);
    const snap = new SnapshotFrame(sim).messageFor(rookie);
    expect(snap.u.some((tuple) => tuple[0] === vip.id)).toBe(true);

    // Priority empty-seat boarding jumps Event VIP to seat #1 and queues the regular fare
    park(rookie, [...vip.position]);
    sim.step();
    expect(rookie.fare?.role).toBe("eventVip");
    expect(rookie.fare?.eventKind).toBe("royalWedding");
    expect(rookie.fareQueue).toHaveLength(1);
    expect(rookie.fareQueue[0]!.customerId).toBe(regularFare.customerId);

    // Dropping off Event VIP pays 3x and promotes the queued regular fare
    const dropEvents = deliver(sim, rookie);
    const [dropoff] = ofKind(dropEvents, "dropoff");
    expect(dropoff).toMatchObject({ event: "royalWedding", role: "eventVip" });
    expect(rookie.fare?.customerId).toBe(regularFare.customerId);
    expect(rookie.fareQueue).toHaveLength(0);
  });

  it("runs Museum Heist end-to-end: getaway gadget + full nitro, police siren, locked-in arrest, 1-arrest cap, and rival hijack", () => {
    const { sim } = setup();
    const getaway = join(sim, "getaway");
    const getaway2 = join(sim, "getaway2");
    const cop = join(sim, "cop");
    const rival = join(sim, "rival");
    // Keep bystanders away from the stop road until each actor takes its turn
    park(getaway, [-300, 400]);
    park(getaway2, [-100, 400]);
    park(cop, [100, 400]);
    park(rival, [300, 400]);

    expect(sim.forceLiveEvent("museumHeist")).toBe(true);
    const robbers = sim.customers.all.filter((c) => c.role === "robber");
    expect(robbers).toHaveLength(LIVE_EVENT_CONFIG.robberCount);
    const sirens = sim.activeLiveEvent()?.sirens ?? [];
    expect(sirens).toHaveLength(LIVE_EVENT_CONFIG.sirenCount);

    // 1. Getaway pickup grants full nitro + 1 free getaway gadget + global fugitive tracking
    // Offset 5m from spawn point (inside 9m PICKUP_RADIUS, clear of any coincidental street parcel)
    getaway.car.nitro = 0.1;
    getaway.item = null;
    park(getaway, [robbers[0]!.position[0] + 5, robbers[0]!.position[1]]);
    const pickupEvents = sim.step();
    expect(getaway.fare?.role).toBe("robber");
    expect(getaway.car.nitro).toBe(1);
    expect(GETAWAY_GADGETS).toContain(getaway.item);
    expect(ofKind(pickupEvents, "getawayGadget")).toEqual([
      { kind: "getawayGadget", net: getaway.net, item: getaway.item },
    ]);
    expect(sim.activeLiveEvent()?.fugitives?.map((f) => f.net)).toContain(getaway.net);

    // Getaway driver cannot vacuum a 2nd kerb robber
    park(getaway, [...robbers[1]!.position]);
    sim.step();
    expect(getaway.fareQueue).toHaveLength(0);
    park(getaway, [-300, 400]);

    // 2nd fugitive carrying an existing item keeps it (not overwritten) while getting full nitro
    getaway2.item = "juggernaut";
    getaway2.car.nitro = 0.2;
    park(getaway2, [...robbers[1]!.position]);
    const pickup2Events = sim.step();
    expect(getaway2.fare?.role).toBe("robber");
    expect(getaway2.item).toBe("juggernaut");
    expect(getaway2.car.nitro).toBe(1);
    expect(ofKind(pickup2Events, "getawayGadget")).toHaveLength(0);
    park(getaway2, [-100, 400]);

    // 2. Police cab drives through a street siren (5m radius)
    const siren = sirens[0]!;
    cop.car.nitro = 0.2;
    park(cop, [siren.x + 2, siren.y]);
    const sirenEvents = sim.step();
    expect(ofKind(sirenEvents, "sirenPicked")).toEqual([
      { kind: "sirenPicked", net: cop.net, sirenId: siren.id },
    ]);
    expect(hasEffect(cop.effects, "policeSiren")).toBe(true);
    expect(cop.car.nitro).toBeCloseTo(0.7, 2);

    // Police cab cannot pick up kerb robber #3 as a getaway driver (robber stays on kerb)
    park(cop, [...robbers[2]!.position]);
    sim.step();
    expect(cop.fare?.role).not.toBe("robber");
    expect(sim.customers.all.some((c) => c.id === robbers[2]!.id)).toBe(true);

    // 3. Police cab boost-rams getaway -> arrests robber to active seat #1 routed to precinct
    getaway.fare!.aboardSeconds = 10;
    const copBeforeMoney = cop.money;
    const arrestEvents = ramCab(sim, cop, getaway);
    const [arrest] = ofKind(arrestEvents, "arrest");
    expect(arrest).toMatchObject({
      net: cop.net,
      victim: getaway.net,
      tip: LIVE_EVENT_CONFIG.arrestInstantTip,
    });
    expect(cop.fare?.role).toBe("arrested");
    expect(cop.fare?.destinationIndex).toBe(arrest!.precinct);
    expect(cop.money).toBe(copBeforeMoney + LIVE_EVENT_CONFIG.arrestInstantTip);
    expect(getaway.fare).toBeNull();

    // 4. Arrested suspect is locked in (rival cannot poach cop)
    cop.fare!.aboardSeconds = 10;
    const blockedPoachEvents = ramCab(sim, rival, cop);
    expect(ofKind(blockedPoachEvents, "poach")).toHaveLength(0);
    expect(cop.fare?.role).toBe("arrested");

    // 5. Max 1 arrested fugitive at a time: cop ramming getaway2 does NOT strip getaway2's robber
    getaway2.fare!.aboardSeconds = 10;
    const cappedEvents = ramCab(sim, cop, getaway2);
    expect(ofKind(cappedEvents, "arrest")).toHaveLength(0);
    expect(ofKind(cappedEvents, "poach")).toHaveLength(0);
    expect(getaway2.fare?.role).toBe("robber");

    // 6. Delivering arrested suspect to precinct pays at least bookingMinPayout (£90)
    const bookingEvents = deliver(sim, cop);
    const [bookingDrop] = ofKind(bookingEvents, "dropoff");
    expect(bookingDrop).toMatchObject({ event: "museumHeist", role: "arrested" });
    expect(bookingDrop!.earned).toBeGreaterThanOrEqual(LIVE_EVENT_CONFIG.bookingMinPayout);

    // 7. Non-police rival boost-ramming getaway2 hijacks robber to priority seat #1 + nitro + gadget
    const rivalRegular = carrying(sim, rival);
    rivalRegular.later = [];
    rival.effects = [];
    rival.item = null;
    rival.car.nitro = 0.2;
    getaway2.fare!.aboardSeconds = 10;
    getaway2.lastPoachedAt = -100;
    const hijackEvents = ramCab(sim, rival, getaway2);
    expect(ofKind(hijackEvents, "poach")).toHaveLength(1);
    expect(rival.fare?.role).toBe("robber");
    expect(rival.fareQueue[0]!.customerId).toBe(rivalRegular.customerId);
    expect(rival.car.nitro).toBe(1);
    expect(GETAWAY_GADGETS).toContain(rival.item);
    expect(ofKind(hijackEvents, "getawayGadget")).toHaveLength(1);
  });

  it("respects private party liveEvents toggle and scales timing cleanly from GO", () => {
    // liveEvents: true on a 60s sprint -> starts 20s after GO (never during countdown)
    const { sim: enabled } = setup({
      party: {
        roundSeconds: 60,
        hardCapSeconds: 60,
        countdownSeconds: 3,
        sharedClock: true,
        liveEvents: true,
      },
    });
    join(enabled, "host");
    join(enabled, "guest");
    enabled.startRound(["host", "guest"]);

    // Hold during 3s countdown -> no event yet
    run(enabled, 2.5);
    expect(enabled.activeLiveEvent()).toBeNull();

    // Pass GO (0.5s later) and advance 19s -> still before 20s scaled start
    run(enabled, 19.5);
    expect(enabled.activeLiveEvent()).toBeNull();

    // Cross 20s after GO -> telegraphs and goes active after 8s
    run(enabled, 1.5);
    expect(enabled.activeLiveEvent()?.phase).toBe("telegraph");
    const started = run(enabled, LIVE_EVENT_CONFIG.telegraphSeconds + 0.5);
    expect(ofKind(started, "liveEventStarted")).toHaveLength(1);
    expect(enabled.activeLiveEvent()?.phase).toBe("active");

    // liveEvents: false -> stays silent for the entire round
    const { sim: disabled } = setup({
      party: {
        roundSeconds: 60,
        hardCapSeconds: 60,
        countdownSeconds: 0,
        sharedClock: true,
        liveEvents: false,
      },
    });
    join(disabled, "host");
    join(disabled, "guest");
    disabled.startRound(["host", "guest"]);
    run(disabled, 45);
    expect(disabled.activeLiveEvent()).toBeNull();
  });

  it("runs Hot Potato end-to-end: rookie visibility, priority swap over VIP, 2s immunity, anti-farming, carrier shove, Shockwave persistence, and delivery", () => {
    const { sim } = setup();
    const a = join(sim, "driverA");
    const b = join(sim, "driverB");
    const c = join(sim, "driverC");
    const rookie = join(sim, "rookie", { rep: 0 });
    park(a, [-300, 400]);
    park(b, [-100, 400]);
    park(c, [100, 400]);
    park(rookie, [300, 400]);

    // Give driver A and driver B existing VIP fares so we prove Hot Potato swaps to seat #1 over any fare
    const aVip = carrying(sim, a);
    aVip.passenger = "vip";
    const bVip = carrying(sim, b);
    bVip.passenger = "vip";

    expect(sim.forceLiveEvent("hotPotato")).toBe(true);
    const hotCustomers = sim.customers.all.filter((cust) => cust.role === "hotPotato");
    expect(hotCustomers).toHaveLength(1);
    const hot = hotCustomers[0]!;

    // Shift-1 rookie sees kerb Hot Potato with flag 4 in snapshots
    park(rookie, [hot.position[0] + 15, hot.position[1]]);
    const rookieSnap = new SnapshotFrame(sim).messageFor(rookie);
    const hotTuple = rookieSnap.u.find((tuple) => tuple[0] === hot.id);
    expect(hotTuple?.[6]).toBe(4);
    park(rookie, [300, 400]);

    // 1. Driver A boards Hot Potato: swaps to active seat #1 over VIP, starts at £25 jackpot
    park(a, [...hot.position]);
    sim.step();
    expect(a.fare?.role).toBe("hotPotato");
    expect(a.fare?.bonus).toBe(hotPotatoJackpot(0));
    expect(a.fare?.hotPotatoPasses).toBe(0);
    expect(a.fareQueue[0]!.customerId).toBe(aVip.customerId);
    expect(sim.activeLiveEvent()?.hotPotatoes).toEqual([
      expect.objectContaining({
        net: a.net,
        passes: 0,
        jackpot: hotPotatoJackpot(0),
        item: "minister",
      }),
    ]);

    // 2. 2.0s pickup immunity blocks early ram at 1.5s
    a.fare!.aboardSeconds = 1.5;
    const blockedEvents = ramCab(sim, b, a);
    expect(ofKind(blockedEvents, "poach")).toHaveLength(0);
    expect(a.fare?.role).toBe("hotPotato");

    // 3. After 2.0s, softer 0.6x closing speed (~10 m/s) steals to priority seat #1, escalates to £50,
    //    tops up timer +5s, suppresses revenge bounty, and grants NO getaway gadget
    run(sim, 0.5);
    a.fare!.aboardSeconds = LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds + 0.5;
    a.fare!.timeLeft = a.fare!.timeLimit - 10;
    a.lastPoachedAt = -100;
    a.revengeTarget = null;
    b.item = null;
    b.revengeTarget = a.net;
    b.revengeUntil = sim.now + 30;
    const pass1Events = ramCab(sim, b, a, 10);
    const [poach1] = ofKind(pass1Events, "poach");
    expect(poach1).toMatchObject({ net: b.net, victim: a.net, instant: true });
    expect(poach1!.revenge).toBeUndefined();
    expect(ofKind(pass1Events, "hotPotatoPassed")).toEqual([
      {
        kind: "hotPotatoPassed",
        net: b.net,
        victim: a.net,
        passes: 1,
        jackpot: hotPotatoJackpot(1),
        item: "minister",
      },
    ]);
    expect(b.fare?.role).toBe("hotPotato");
    expect(b.fare?.bonus).toBe(hotPotatoJackpot(1));
    expect(b.fareQueue[0]!.customerId).toBe(bVip.customerId);
    expect(b.item).toBeNull();
    expect(ofKind(pass1Events, "getawayGadget")).toHaveLength(0);
    expect(b.fare!.timeLeft).toBeGreaterThan(b.fare!.timeLimit - 6);
    expect(a.revengeTarget).toBeNull();

    // 4. Anti-farming: immediate A -> B -> A bounce-back does NOT increment passes/jackpot
    run(sim, 0.5);
    b.fare!.aboardSeconds = LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds + 0.5;
    b.lastPoachedAt = -100;
    const bounceEvents = ramCab(sim, a, b);
    expect(ofKind(bounceEvents, "hotPotatoPassed")).toEqual([
      {
        kind: "hotPotatoPassed",
        net: a.net,
        victim: b.net,
        passes: 1,
        jackpot: hotPotatoJackpot(1),
        item: "minister",
      },
    ]);
    expect(a.fare?.bonus).toBe(hotPotatoJackpot(1));

    // 5. Third cab C stealing from A DOES increment passes -> 2 (£75)
    run(sim, 0.5);
    a.fare!.aboardSeconds = LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds + 0.5;
    a.lastPoachedAt = -100;
    const pass2Events = ramCab(sim, c, a);
    expect(ofKind(pass2Events, "hotPotatoPassed")).toEqual([
      {
        kind: "hotPotatoPassed",
        net: c.net,
        victim: a.net,
        passes: 2,
        jackpot: hotPotatoJackpot(2),
        item: "minister",
      },
    ]);
    expect(c.fare?.bonus).toBe(hotPotatoJackpot(2));

    // 6. Carrier counterplay: C boost-ramming B (non-VIP/regular) refills full nitro, shoves hard, keeps Hot Potato
    run(sim, 0.5);
    const clearFares = (cab: ReturnType<typeof join>) => {
      cab.fare = null;
      cab.fareQueue = [];
    };
    clearFares(b);
    b.lastPoachedAt = -100;
    const cBeforeMoney = c.money;
    const counterEvents = ramCab(sim, c, b, 18, 0.2);
    expect(ofKind(counterEvents, "bashShove")).toContainEqual(
      expect.objectContaining({
        net: c.net,
        victim: b.net,
      }),
    );
    expect(c.money).toBe(cBeforeMoney);
    expect(c.car.nitro).toBe(1);
    expect(Math.hypot(b.car.vx, b.car.vy)).toBeGreaterThanOrEqual(
      LIVE_EVENT_CONFIG.hotPotatoCarrierShove - 1,
    );
    expect(c.fare?.role).toBe("hotPotato");

    // 7. Full-cab kerb ejection preserves escalated passes, item & lastVictim across kerb release & re-pickup
    run(sim, 0.5);
    c.fare!.aboardSeconds = LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds + 0.5;
    c.fare!.dropoffShieldUntil = -Infinity;
    c.lastPoachedAt = -100;
    const filler = carrying(sim, b);
    filler.later = [];
    b.fareQueue = [{ ...filler }, { ...filler }];
    const ejectEvents = ramCab(sim, b, c);
    expect(ofKind(ejectEvents, "poach")).toHaveLength(1);
    expect(c.fare).toBeNull();
    const ejected = sim.customers.all.find((cust) => cust.role === "hotPotato");
    expect(ejected).toBeDefined();
    expect(ejected!.hotPotatoPasses).toBe(3);
    expect(ejected!.hotPotatoLastVictim).toBe(c.net);
    expect(ejected!.hotPotatoItem).toBe("minister");

    clearFares(b);
    park(b, [...ejected!.position]);
    sim.step();
    expect(b.fare?.role).toBe("hotPotato");
    expect(b.fare?.hotPotatoPasses).toBe(3);
    expect(b.fare?.hotPotatoLastVictim).toBe(c.net);
    expect(b.fare?.bonus).toBe(hotPotatoJackpot(3));

    // 8. Delivering Hot Potato pays 2.5x fare + escalated jackpot and clears liveEvent.hotPotatoes
    const dropEvents = deliver(sim, b);
    const [dropoff] = ofKind(dropEvents, "dropoff");
    expect(dropoff).toMatchObject({
      event: "hotPotato",
      role: "hotPotato",
      bonus: hotPotatoJackpot(3),
    });
    expect(sim.activeLiveEvent()?.hotPotatoes).toBeUndefined();
  });

  it("spawns dual Hot Potato targets (Minister + Red Briefcase) sharing the farthest landmark, pays Reunion Bonus together, and steals 1 off a double-loaded cab", () => {
    const base = buildTestCity();
    const multiLandmarkData: CityData = {
      ...base,
      landmarks: [
        { id: "west", name: "West Hall", position: [-380, -300] },
        { id: "east", name: "East Hall", position: [380, -300] },
        { id: "north", name: "North Tower", position: [0, 380] },
      ],
    };
    const city = createCityRuntime("london", multiLandmarkData);
    const { sim } = setup({ city });
    const carrier = join(sim, "carrier");
    const thief = join(sim, "thief");
    park(carrier, [-300, 380]);
    park(thief, [300, 380]);

    expect(sim.forceLiveEvent("hotPotato")).toBe(true);
    const targets = sim.customers.all.filter((c) => c.role === "hotPotato");
    expect(targets).toHaveLength(2);
    expect(targets.map((t) => t.hotPotatoItem).sort()).toEqual(["briefcase", "minister"]);
    // Both targets route to the exact same shared farthest landmark
    expect(targets[0]!.destinationIndex).toBe(targets[1]!.destinationIndex);

    // Carrier boards BOTH Minister and Red Briefcase
    park(carrier, [...targets[0]!.position]);
    sim.step();
    park(carrier, [...targets[1]!.position]);
    sim.step();
    expect(carrier.fare?.role).toBe("hotPotato");
    expect(carrier.fareQueue.some((q) => q.role === "hotPotato")).toBe(true);
    expect(sim.activeLiveEvent()?.hotPotatoes).toHaveLength(2);

    // Thief stealing from a double-loaded cab rips 1 away and leaves the other aboard
    carrier.fare!.aboardSeconds = 10;
    carrier.fareQueue[0]!.aboardSeconds = 10;
    const stealEvents = ramCab(sim, thief, carrier);
    expect(ofKind(stealEvents, "hotPotatoPassed")).toHaveLength(1);
    expect(thief.fare?.role).toBe("hotPotato");
    expect(carrier.fare?.role).toBe("hotPotato");
    expect(carrier.fareQueue).toHaveLength(0);

    // Carrier steals it back so carrier holds BOTH again (escalated to £50 + £25 -> Reunion Bonus £100)
    run(sim, 0.5);
    thief.fare!.aboardSeconds = 10;
    thief.lastPoachedAt = -100;
    carrier.lastPoachedAt = -100;
    ramCab(sim, carrier, thief);
    expect(carrier.fare?.role).toBe("hotPotato");
    expect(carrier.fareQueue.some((q) => q.role === "hotPotato")).toBe(true);

    const expectedReunion = hotPotatoReunionBonus(carrier.fare!.bonus, carrier.fareQueue[0]!.bonus);
    expect(expectedReunion).toBeGreaterThanOrEqual(LIVE_EVENT_CONFIG.hotPotatoReunionMinBonus);

    // Single stop delivers BOTH together and pays the Reunion Bonus
    park(carrier, city.dropoffs[carrier.fare!.destinationIndex]!);
    const dropEvents = sim.step();
    const [dropoff] = ofKind(dropEvents, "dropoff");
    expect(dropoff).toMatchObject({
      event: "hotPotato",
      role: "hotPotato",
      reunionBonus: expectedReunion,
    });
    expect(carrier.fare).toBeNull();
    expect(carrier.fareQueue).toHaveLength(0);
    expect(sim.activeLiveEvent()?.hotPotatoes).toBeUndefined();
  });

  it("runs Tourist Flood Hop-On/Hop-Off end-to-end: converts active/group fares on portal entry, blocks new regular pickups & poaches, scoops up to 8 routed Tourists, drive-through Hop-Off pays Crowd Multiplier & scoops waiting Tourists in one sweep, supports steal/shakedown/auto-unload", () => {
    const city = createCityRuntime("london", buildTestCity());
    const { sim } = setup({ city });
    const busA = join(sim, "busA");
    const busB = join(sim, "busB");
    const regularCab = join(sim, "regularCab");
    park(busA, [-300, 380]);
    park(busB, [0, 380]);
    park(regularCab, [300, 380]);

    // Give busA an active multi-stop group fare BEFORE entering the Bus Portal
    const existingFare = carrying(sim, busA);
    const laterDest = existingFare.destinationIndex === 0 ? 1 : 0;
    existingFare.later.push({
      destination: city.data.landmarks[laterDest]!,
      destinationIndex: laterDest,
      distance: 200,
    });
    const expectedConverted = [existingFare.destinationIndex, laterDest];

    expect(sim.forceLiveEvent("touristFlood")).toBe(true);
    const eventView = sim.activeLiveEvent();
    expect(eventView?.kind).toBe("touristFlood");
    expect(eventView?.busPortals?.length).toBeGreaterThanOrEqual(1);
    expect(eventView?.tourHubs?.length).toBeGreaterThanOrEqual(2);

    const kerbTourists = sim.customers.all.filter((c) => c.role === "tourist");
    expect(kerbTourists.length).toBeGreaterThanOrEqual(LIVE_EVENT_CONFIG.touristsPerSite * 2);
    // Every kerb Tourist has a real destination landmark from the active Tour Stops
    for (const t of kerbTourists) {
      expect(eventView!.tourHubs).toContain(t.destinationIndex);
    }

    // 1. Regular non-bus cab CANNOT pick up kerb tourists as a normal fare
    park(regularCab, [...kerbTourists[0]!.position]);
    sim.step();
    expect(regularCab.fare).toBeNull();
    expect(sim.customers.all.some((c) => c.id === kerbTourists[0]!.id)).toBe(true);
    park(regularCab, [300, 380]);

    // 2. Opt-in Red Bus Portal morphs busA into a Double-Decker and immediately converts active group fare to Tourists
    const portal =
      eventView!.busPortals!.find((p) =>
        expectedConverted.every((idx) => {
          const d = city.dropoffs[idx]!;
          return Math.hypot(p.x - d[0], p.y - d[1]) > LIVE_EVENT_CONFIG.tourHopOffRadius + 5;
        }),
      ) ?? eventView!.busPortals![0]!;
    busA.car.nitro = 0.2;
    park(busA, [portal.x + 1, portal.y]);
    const portalEvents = sim.step();
    expect(ofKind(portalEvents, "busPortalEntered")).toEqual([
      { kind: "busPortalEntered", net: busA.net, portalId: portal.id, converted: 2 },
    ]);
    expect(hasEffect(busA.effects, "tourBus")).toBe(true);
    expect(busA.car.nitro).toBeCloseTo(0.7, 2);
    expect(busA.fare).toBeNull();
    expect(busA.fareQueue).toHaveLength(0);
    expect(busA.tourDestinations).toEqual(expectedConverted);
    expect(sim.selfState(busA).tourists).toBe(2);
    expect(sim.selfState(busA).tourStops).toEqual(
      expect.arrayContaining([
        { landmark: existingFare.destinationIndex, count: 1 },
        { landmark: laterDest, count: 1 },
      ]),
    );

    // 2b. A Tour Bus CANNOT pick up new regular kerb fares AND CANNOT poach a rival's VIP fare!
    const regularKerb = sim.customers.all.find((c) => !c.role);
    expect(regularKerb).toBeDefined();
    park(busA, [...regularKerb!.position]);
    sim.step();
    expect(busA.fare).toBeNull();
    expect(sim.customers.all.some((c) => c.id === regularKerb!.id)).toBe(true);

    const vipFare = carrying(sim, regularCab);
    vipFare.passenger = "vip";
    vipFare.aboardSeconds = 10;
    const poachAttempt = ramCab(sim, busA, regularCab);
    expect(ofKind(poachAttempt, "poach")).toHaveLength(0);
    expect(busA.fare).toBeNull();
    expect(regularCab.fare?.customerId).toBe(vipFare.customerId);
    regularCab.fare = null;
    busA.tourDestinations = [];

    // Portal stays reusable for busB (empty fare -> no converted field)!
    park(busB, [portal.x + 1, portal.y]);
    const portalBEvents = sim.step();
    expect(ofKind(portalBEvents, "busPortalEntered")).toEqual([
      { kind: "busPortalEntered", net: busB.net, portalId: portal.id },
    ]);
    expect(hasEffect(busB.effects, "tourBus")).toBe(true);
    expect(busB.tourDestinations).toHaveLength(0);
    park(busB, [0, 380]);

    // 3. Drive-through Hop-On loads routed Tourists onto top deck (busA scoops while cruising at 22 m/s)
    const remainingKerb = sim.customers.all.filter((c) => c.role === "tourist");
    for (const t of remainingKerb) {
      if (busA.tourDestinations.length >= 6) break;
      park(busA, [t.position[0] + 4, t.position[1]]);
      busA.car.vx = 22; // cruising below 28 m/s scoop speed
      const scoopEvents = sim.step();
      const scooped = ofKind(scoopEvents, "tourScoop").filter((e) => e.net === busA.net);
      if (scooped.length > 0) {
        expect(scooped[0]).toMatchObject({
          net: busA.net,
          capacity: LIVE_EVENT_CONFIG.tourBusCapacity,
          destination: expect.any(Number),
          x: expect.any(Number),
          y: expect.any(Number),
        });
      }
    }
    expect(busA.tourDestinations.length).toBeGreaterThanOrEqual(4);
    const loadedCount = busA.tourDestinations.length;
    const selfA = sim.selfState(busA);
    expect(selfA.tourists).toBe(loadedCount);
    expect(selfA.tourStops?.reduce((sum, s) => sum + s.count, 0)).toBe(loadedCount);

    // 4. Landmark Photo Burst pays £2 x riders within 55m and respects 10s cooldown
    // Pick a landmark NOT in busA.tourDestinations (or park > 18m away so Hop-Off doesn't consume it)
    const sightIdx = 0;
    const sightPos = city.dropoffs[sightIdx]!;
    const moneyBeforeSight = busA.money;
    busA.tourSights.clear();
    park(busA, [sightPos[0] + 35, sightPos[1]]);
    const sightEvents = sim.step();
    const [sight] = ofKind(sightEvents, "tourSight");
    expect(sight).toMatchObject({
      net: busA.net,
      landmark: sightIdx,
      riders: loadedCount,
      amount: LIVE_EVENT_CONFIG.tourSightPayPerRider * loadedCount,
    });
    expect(busA.money).toBeCloseTo(moneyBeforeSight + sight!.amount, 2);
    const repeatSightEvents = sim.step();
    expect(ofKind(repeatSightEvents, "tourSight")).toHaveLength(0);

    // 5. Bus-on-Bus boost-ram steals up to 2 real destination entries onto busB
    busA.lastPoachedAt = -100;
    const beforeBusA = busA.tourDestinations.length;
    const expectedStolenDests = busA.tourDestinations.slice(-LIVE_EVENT_CONFIG.tourStealMax);
    const stealEvents = ramCab(sim, busB, busA);
    const [tourSteal] = ofKind(stealEvents, "tourSteal");
    expect(tourSteal).toMatchObject({
      net: busB.net,
      victim: busA.net,
      stolen: LIVE_EVENT_CONFIG.tourStealMax,
    });
    expect(busB.tourDestinations).toEqual(expectedStolenDests);
    expect(busA.tourDestinations).toHaveLength(beforeBusA - LIVE_EVENT_CONFIG.tourStealMax);

    // 6. Regular cab boost-ramming loaded busA pays £25 shakedown + full Nitro (1.0) & spills 1 Tourist keeping its destination
    run(sim, 0.5);
    busA.lastPoachedAt = -100;
    regularCab.car.nitro = 0.1;
    const spilledDest = busA.tourDestinations.at(-1)!;
    const beforeSpill = busA.tourDestinations.length;
    const idsBeforeSpill = new Set(sim.customers.all.map((c) => c.id));
    const shakeEvents = ramCab(sim, regularCab, busA);
    expect(ofKind(shakeEvents, "tourSpill")).toContainEqual(
      expect.objectContaining({
        net: regularCab.net,
        victim: busA.net,
        money: LIVE_EVENT_CONFIG.tourBusSpillMoney,
      }),
    );
    expect(regularCab.car.nitro).toBe(1);
    expect(busA.tourDestinations).toHaveLength(beforeSpill - 1);
    const spawnedSpill = sim.customers.all.find(
      (c) => c.role === "tourist" && !idsBeforeSpill.has(c.id),
    );
    expect(spawnedSpill?.destinationIndex).toBe(spilledDest);

    // 7. Drive-through Hop-Off at cruising speed (25 m/s) unloads ONLY matching riders with Crowd Multiplier,
    // keeps other-destination riders aboard, skips sight double-dip, AND scoops a waiting Tourist in the SAME tick!
    const stopA = eventView!.tourHubs![0]!;
    const stopB = eventView!.tourHubs![1]!;
    const stopAPos = city.dropoffs[stopA]!;
    busB.tourDestinations = [stopA, stopA, stopA, stopB, stopB, stopB, stopB, stopB]; // 8/8 FULL!
    busB.tourSights.clear();
    busB.car.nitro = 0.1;
    const streakBefore = busB.streak;
    // Place a waiting Tourist right beside stopA bound for stopB
    const waitingAtA = sim.customers.spawnTouristAt(
      [stopAPos[0] + 6, stopAPos[1]],
      sim.now,
      30,
      undefined,
      stopB,
    );
    expect(waitingAtA).not.toBeNull();
    park(busB, [stopAPos[0] + 8, stopAPos[1]]);
    busB.car.vx = 25; // cruising at 25 m/s — no stopping required!
    const hopOffEvents = sim.step();
    const [unload] = ofKind(hopOffEvents, "tourUnload");
    const expectedPayout = tourHopOffPayout(3, 8);
    expect(unload).toMatchObject({
      net: busB.net,
      landmark: stopA,
      riders: 3,
      earned: expectedPayout.earned,
      remaining: 5,
      crowdMult: expectedPayout.crowdMult,
    });
    expect(unload!.auto).toBeUndefined();
    expect(busB.car.nitro).toBe(1); // >= 3 riders dropped refills Nitro to 1.0
    expect(busB.streak).toBe(streakBefore + 1);
    // No sight double-dip on stopA in the same sweep
    expect(
      ofKind(hopOffEvents, "tourSight").some((e) => e.net === busB.net && e.landmark === stopA),
    ).toBe(false);
    // Waiting Tourist at stopA hopped on in the exact same tick into the freshly freed seat!
    expect(ofKind(hopOffEvents, "tourScoop").some((e) => e.net === busB.net)).toBe(true);
    expect(busB.tourDestinations).toEqual([stopB, stopB, stopB, stopB, stopB, stopB]);

    // 8. When tourBus timer expires while busA still carries tourists, auto-unload pays £5 x riders
    busA.tourDestinations = [stopA, stopB];
    busA.effects = [{ kind: "tourBus", remaining: 0.01 }];
    park(busA, [-300, 380]);
    const expireEvents = sim.step();
    const [autoUnload] = ofKind(expireEvents, "tourUnload");
    expect(autoUnload).toMatchObject({
      net: busA.net,
      riders: 2,
      earned: LIVE_EVENT_CONFIG.tourAutoUnloadPerRider * 2,
      remaining: 0,
      auto: true,
    });
    expect(busA.tourDestinations).toHaveLength(0);

    // 9. Rolling refill skips Tour Stops while an active Tour Bus is within 30m, then refills once clear
    const stop0 = eventView!.tourHubs![0]!;
    const stop1 = eventView!.tourHubs![1]!;
    const stop0Pos = city.dropoffs[stop0]!;
    const stop1Pos = city.dropoffs[stop1]!;
    sim.customers.clearEventCustomers();
    busA.effects = [{ kind: "tourBus", remaining: 20 }];
    busB.effects = [{ kind: "tourBus", remaining: 20 }];
    park(busB, [stop0Pos[0] + 10, stop0Pos[1]]);
    park(busA, [stop1Pos[0] + 10, stop1Pos[1]]);
    run(sim, LIVE_EVENT_CONFIG.touristRefillIntervalSeconds + 0.2);
    expect(sim.customers.all.filter((c) => c.role === "tourist")).toHaveLength(0);
    // Move busB clear (> 30m) of stop0 and advance to the next rolling refill tick
    park(busB, [-300, 380]);
    run(sim, LIVE_EVENT_CONFIG.touristRefillIntervalSeconds + 0.2);
    expect(sim.customers.all.filter((c) => c.role === "tourist").length).toBeGreaterThanOrEqual(
      LIVE_EVENT_CONFIG.touristsPerSite,
    );
  });
});
