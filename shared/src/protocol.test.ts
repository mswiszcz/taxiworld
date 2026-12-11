import { describe, expect, it } from "vitest";
import { ITEM_IDS, MAX_MESSAGE_BYTES } from "./constants.ts";
import { EFFECT_KINDS } from "./effects.ts";
import { AIR_STUNT_KINDS } from "./physics.ts";
import { PARODY_CREATIVES, type AdAssignment } from "./ads.ts";
import { defaultPersona, encodePersona } from "./persona.ts";
import {
  adsLoadedMessages,
  clientMessageSchema,
  decodeCar,
  decodeSnapshot,
  effectBits,
  encodeCar,
  encodeCustomer,
  effectsFromBits,
  encodeSnapshot,
  isPartyMessage,
  type Snapshot,
} from "./protocol.ts";

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    tick: 42,
    cars: [
      {
        net: 3,
        x: 12.34,
        y: -56.78,
        z: 0.5,
        heading: 1.234,
        vx: 20.01,
        vy: -3.5,
        drifting: true,
        hasFare: false,
        onShift: true,
        parked: false,
        airborne: true,
        vip: false,
        immune: true,
        boosting: true,
        tier: "gold",
        effects: ["juggernaut", "overdrive"],
      },
    ],
    traffic: [
      { id: 7, x: 1.5, y: 2.25, heading: -0.5, lift: 0, knocked: false, deck: false },
      { id: 8, x: 3, y: 4, heading: 1, lift: 0.75, knocked: true, deck: false },
      { id: 9, x: 5, y: 6, heading: 2, lift: 0, knocked: true, deck: false },
      { id: 10, x: 7, y: 8, heading: 0, lift: 0, knocked: false, deck: true },
      { id: 11, x: 9, y: 1, heading: 0, lift: 0.5, knocked: true, deck: true },
    ],
    customers: [
      { id: 9, x: 100, y: 200, destination: 4, passenger: "regular", stops: 1 },
      { id: 10, x: 1, y: 2, destination: 0, passenger: "group", stops: 3 },
    ],
    parcels: [{ id: 2, x: -4, y: 8.5, item: "magnet" }],
    coins: [
      { site: 12, mask: 0b101101 },
      { site: 0, mask: 1 },
    ],
    board: [{ net: 3, money: 123.45 }],
    crown: { net: 3, x: 12.34, y: -56.78 },
    liveEvent: null,
    self: {
      net: 3,
      timeLeft: 44.5,
      money: 123.45,
      fares: 4,
      poaches: 1,
      onShift: true,
      fare: {
        customerId: 9,
        destination: 4,
        timeLeft: 10.25,
        timeLimit: 30,
        tips: 2.5,
        passenger: "drifter",
        bonus: 7.5,
        stopsLeft: 0,
      },
      item: "superBumper",
      effects: [{ kind: "overdrive", remaining: 1.5 }],
      streak: 4,
      tier: "gold",
      rank: 1,
      ranked: 12,
      lastInputSeq: 99,
      nitro: 0.67,
      boosting: true,
      wallet: 15,
      mission: {
        id: "m-fares-3",
        text: "Deliver 3 passengers",
        progress: 1,
        target: 3,
        reward: 10,
        done: false,
      },
    },
    ...overrides,
  };
}

describe("snapshot encoding", () => {
  it("round-trips every field", () => {
    const original = snapshot();
    expect(decodeSnapshot(encodeSnapshot(original))).toEqual(original);
  });

  it("survives JSON transport", () => {
    const original = snapshot({ crown: null });
    const wire = JSON.parse(JSON.stringify(encodeSnapshot(original)));
    expect(decodeSnapshot(wire)).toEqual(original);
  });

  it("round-trips chaosOrb across telegraph, claimed windup, and null states", () => {
    const telegraph = snapshot({
      chaosOrb: { kind: "pinballBomb", phase: "telegraph", landmark: 2, remaining: 9.4 },
    });
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(telegraph))))).toEqual(
      telegraph,
    );

    const windup = snapshot({
      chaosOrb: {
        kind: "hyperLondon",
        phase: "windup",
        landmark: 1,
        remaining: 2.7,
        claimerNet: 5,
        claimerName: "Ace",
      },
      traps: [
        { id: 1, kind: "oilSlick", x: 12.34, y: -56.78 },
        { id: 2, kind: "rocketSpring", x: -4.5, y: 8.25 },
      ],
    });
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(windup))))).toEqual(windup);

    const empty = snapshot({ chaosOrb: null });
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(empty))))).toEqual(empty);
  });

  it("rounds positions to centimetres", () => {
    const encoded = encodeSnapshot(
      snapshot({
        traffic: [
          { id: 1, x: 1.23456, y: 0, heading: 0.12345, lift: 0, knocked: false, deck: false },
        ],
      }),
    );
    expect(encoded.r[0]).toEqual([1, 1.23, 0, 0.123]);
  });

  it("sends lift only for knocked traffic", () => {
    const encoded = encodeSnapshot(
      snapshot({
        traffic: [{ id: 1, x: 0, y: 0, heading: 0, lift: 0.4567, knocked: true, deck: false }],
      }),
    );
    expect(encoded.r[0]).toEqual([1, 0, 0, 0, 0.46, 1]);
  });

  it("rounds nitro to four decimals", () => {
    const original = snapshot();
    const encoded = encodeSnapshot({ ...original, self: { ...original.self, nitro: 1 / 3 } });
    expect(encoded.s.nitro).toBe(0.3333);
  });

  it("packs coin groups as site and mask", () => {
    expect(encodeSnapshot(snapshot()).m).toEqual([
      [12, 45],
      [0, 1],
    ]);
  });

  it("encodes a regular one-stop customer as four elements", () => {
    const customer = snapshot().customers[0]!;
    expect(encodeSnapshot(snapshot({ customers: [customer] })).u[0]).toEqual([9, 100, 200, 4]);
  });

  it("round-trips a regular one-stop customer", () => {
    const original = snapshot({
      customers: [{ id: 1, x: 5, y: 6, destination: 2, passenger: "regular", stops: 1 }],
    });
    expect(decodeSnapshot(encodeSnapshot(original)).customers).toEqual(original.customers);
  });

  it("round-trips a group customer with three stops", () => {
    const group = {
      id: 1,
      x: 5,
      y: 6,
      destination: 2,
      passenger: "group" as const,
      stops: 3,
    };
    expect(encodeCustomer(group)).toHaveLength(6);
    expect(decodeSnapshot(encodeSnapshot(snapshot({ customers: [group] }))).customers).toEqual([
      group,
    ]);
  });

  it("decodes an unknown passenger index as regular", () => {
    const wire = JSON.parse(JSON.stringify(encodeSnapshot(snapshot())));
    wire.u = [[1, 5, 6, 2, 99, 2]];
    expect(decodeSnapshot(wire).customers[0]).toMatchObject({ passenger: "regular", stops: 2 });
  });

  it("decodes a missing passenger index as regular with one stop", () => {
    const wire = JSON.parse(JSON.stringify(encodeSnapshot(snapshot())));
    wire.u = [[1, 5, 6, 2]];
    expect(decodeSnapshot(wire).customers[0]).toMatchObject({ passenger: "regular", stops: 1 });
  });

  it.each([true, false])("round-trips a car with vip %s", (vip) => {
    const car = { ...snapshot().cars[0]!, vip };
    expect(decodeCar(encodeCar(car))).toEqual(car);
  });

  it.each(AIR_STUNT_KINDS)("round-trips car stunt %s alongside all effects", (stunt) => {
    const car = { ...snapshot().cars[0]!, effects: [...EFFECT_KINDS], stunt };
    expect(decodeCar(encodeCar(car))).toEqual(car);
  });

  it("packs cars into flat arrays", () => {
    const encoded = encodeSnapshot(snapshot());
    expect(encoded.c[0]).toEqual([3, 12.34, -56.78, 0.5, 1.234, 20.01, -3.5, 213, 5, 2]);
  });

  it("decodes an unknown parcel item index as the first item", () => {
    const wire = JSON.parse(JSON.stringify(encodeSnapshot(snapshot())));
    wire.p = [[2, -4, 8.5, 99]];
    expect(decodeSnapshot(wire).parcels[0]).toMatchObject({ item: "juggernaut" });
  });

  it("round-trips every ItemId and EffectKind", () => {
    const baseCar = snapshot().cars[0]!;
    const allEffects = [...EFFECT_KINDS];
    const original = snapshot({
      cars: [{ ...baseCar, effects: allEffects }],
      parcels: ITEM_IDS.map((item, i) => ({ id: i + 1, x: i * 10, y: -i * 5, item })),
      self: {
        ...snapshot().self,
        effects: allEffects.map((kind, i) => ({ kind, remaining: i + 1 })),
      },
    });
    const decoded = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(original))));
    expect(decoded.parcels.map((parcel) => parcel.item)).toEqual([...ITEM_IDS]);
    expect(decoded.cars[0]!.effects).toEqual(allEffects);
    expect(decoded.self.effects).toEqual(original.self.effects);
  });

  it("round-trips an active liveEvent with sirens, fugitives, and event/robber customers", () => {
    const vipCustomer = {
      id: 42,
      x: 10,
      y: 20,
      destination: 1,
      passenger: "vip" as const,
      stops: 1,
      role: "eventVip" as const,
    };
    const robberCustomer = {
      id: 43,
      x: -5,
      y: 12.5,
      destination: 2,
      passenger: "vip" as const,
      stops: 1,
      role: "robber" as const,
    };
    const original = snapshot({
      liveEvent: {
        kind: "museumHeist",
        phase: "active",
        landmark: 3,
        remaining: 31.4,
        sirens: [
          { id: 1, x: 15.25, y: -8.5 },
          { id: 2, x: -20, y: 40.75 },
        ],
        fugitives: [{ net: 7, x: 100.5, y: -50.25 }],
      },
      customers: [vipCustomer, robberCustomer],
      self: {
        ...snapshot().self,
        fare: { ...snapshot().self.fare!, role: "arrested" },
        queued: [{ destination: 1, passenger: "regular", stops: 1, role: "eventVip" }],
      },
    });
    const encoded = encodeSnapshot(original);
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encoded)))).toEqual(original);
  });

  it("round-trips a telegraph VIP gathering liveEvent", () => {
    const original = snapshot({
      liveEvent: { kind: "royalWedding", phase: "telegraph", landmark: 2, remaining: 7.5 },
    });
    const encoded = encodeSnapshot(original);
    expect(encoded.e).toEqual([0, 0, 2, 7.5]);
    expect(decodeSnapshot(encoded)).toEqual(original);
  });

  it("round-trips an active hotPotato liveEvent with dual carriers, sites, and briefcase customer", () => {
    const ministerCustomer = {
      id: 44,
      x: 15.25,
      y: -30.5,
      destination: 4,
      passenger: "vip" as const,
      stops: 1,
      role: "hotPotato" as const,
      hotPotatoItem: "minister" as const,
    };
    const briefcaseCustomer = {
      id: 45,
      x: -40.5,
      y: 22.25,
      destination: 4,
      passenger: "vip" as const,
      stops: 1,
      role: "hotPotato" as const,
      hotPotatoItem: "briefcase" as const,
    };
    const original = snapshot({
      liveEvent: {
        kind: "hotPotato",
        phase: "active",
        landmark: 1,
        remaining: 26.5,
        sites: [1, 3],
        hotPotatoes: [
          { net: 7, x: 100.25, y: -42.75, passes: 3, jackpot: 100, item: "minister" },
          { net: 9, x: -18.5, y: 64.25, passes: 1, jackpot: 50, item: "briefcase" },
        ],
      },
      customers: [ministerCustomer, briefcaseCustomer],
      self: {
        ...snapshot().self,
        fare: {
          ...snapshot().self.fare!,
          passenger: "vip",
          bonus: 50,
          role: "hotPotato",
          hotPotatoItem: "briefcase",
        },
      },
    });
    const encoded = encodeSnapshot(original);
    expect(encoded.e).toEqual([
      5,
      1,
      1,
      26.5,
      [],
      [],
      [
        [7, 100.25, -42.75, 3, 100, 0],
        [9, -18.5, 64.25, 1, 50, 1],
      ],
      [1, 3],
    ]);
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encoded)))).toEqual(original);
  });

  it("round-trips a touristFlood liveEvent with portals, hubs, loaded tour buses, and kerb tourists", () => {
    const touristCustomer = {
      id: 71,
      x: 8.5,
      y: 12.25,
      destination: 2,
      passenger: "regular" as const,
      stops: 1,
      role: "tourist" as const,
    };
    const original = snapshot({
      liveEvent: {
        kind: "touristFlood",
        phase: "active",
        landmark: 0,
        remaining: 31.2,
        sites: [0, 2, 4],
        busPortals: [
          { id: 1, x: 25.5, y: -14.25 },
          { id: 2, x: -80.25, y: 40.5 },
        ],
        tourHubs: [1, 3],
        tourBuses: [{ net: 4, count: 5 }],
      },
      customers: [touristCustomer],
      self: {
        ...snapshot().self,
        tourists: 4,
        tourStops: [
          { landmark: 1, count: 3 },
          { landmark: 3, count: 1 },
        ],
      },
    });
    const encoded = encodeSnapshot(original);
    expect(decodeSnapshot(JSON.parse(JSON.stringify(encoded)))).toEqual(original);
  });
});

describe("effect bits", () => {
  it("restores the same effect set", () => {
    expect(effectsFromBits(effectBits(["magnet", "juggernaut", "spin"]))).toEqual([
      "juggernaut",
      "magnet",
      "spin",
    ]);
  });

  it("encodes no effects as zero", () => {
    expect(effectBits([])).toBe(0);
  });
});

describe("clientMessageSchema", () => {
  it("accepts useItem", () => {
    expect(clientMessageSchema.safeParse({ t: "useItem" }).success).toBe(true);
  });

  it("accepts devPower orb actions", () => {
    expect(
      clientMessageSchema.safeParse({ t: "devPower", action: "spawnOrb", orb: "hyperLondon" })
        .success,
    ).toBe(true);
    expect(
      clientMessageSchema.safeParse({ t: "devPower", action: "triggerOrb", orb: "pinballBomb" })
        .success,
    ).toBe(true);
  });

  it("accepts startShift with optional Poki profile update", () => {
    const parsed = clientMessageSchema.parse({
      t: "startShift",
      profile: {
        rep: 250,
        loadout: { cosmetics: {}, plate: "TAXI1" },
        firstShiftEligible: false,
        coinBoostShifts: 1,
        startItem: "juggernaut",
      },
    });
    expect(parsed).toMatchObject({
      t: "startShift",
      profile: {
        rep: 250,
        coinBoostShifts: 1,
        startItem: "juggernaut",
      },
    });
  });

  it("accepts hello with Poki stateless profile", () => {
    const parsed = clientMessageSchema.parse({
      t: "hello",
      token: "poki-local",
      city: "london",
      day: "2026-12-10",
      car: "cabbie",
      persona: encodePersona(defaultPersona("male")),
      platform: "poki",
      profile: {
        id: "poki-12345678",
        name: "Cabby1",
        rep: 120,
        firstShiftEligible: true,
      },
    });
    expect(parsed).toMatchObject({
      t: "hello",
      platform: "poki",
      profile: { id: "poki-12345678", name: "Cabby1", rep: 120, firstShiftEligible: true },
    });
  });

  it("rejects hello Poki profile with invalid id", () => {
    expect(
      clientMessageSchema.safeParse({
        t: "hello",
        token: "poki-local",
        city: "london",
        day: "2026-12-10",
        car: "cabbie",
        persona: encodePersona(defaultPersona("male")),
        profile: { id: "bad", name: "Cabby1" },
      }).success,
    ).toBe(false);
  });

  it("rejects unknown message types", () => {
    expect(clientMessageSchema.safeParse({ t: "teleport" }).success).toBe(false);
  });

  describe("with an input", () => {
    const input = { t: "input", seq: 1, throttle: 1, steer: 0, handbrake: false };

    it("accepts a held nitro", () => {
      expect(clientMessageSchema.parse({ ...input, nitro: true })).toMatchObject({ nitro: true });
    });

    it("rejects a dash without nitro", () => {
      expect(clientMessageSchema.safeParse({ ...input, dash: true }).success).toBe(false);
    });

    it("ignores a legacy hop flag", () => {
      const parsed = clientMessageSchema.parse({ ...input, nitro: false, hop: true });
      expect(parsed).not.toHaveProperty("hop");
    });
  });
});

describe("hello", () => {
  const hello = {
    t: "hello",
    token: "abc",
    car: "cabbie",
    persona: encodePersona(defaultPersona("male")),
  };
  const parsed = { ...hello, persona: defaultPersona("male") };

  it("joins a public city", () => {
    expect(clientMessageSchema.parse({ ...hello, city: "london", day: "2026-12-06" })).toEqual({
      ...parsed,
      city: "london",
      day: "2026-12-06",
    });
  });

  it("rejects a public join without a day", () => {
    expect(clientMessageSchema.safeParse({ ...hello, city: "london" }).success).toBe(false);
  });

  it("rejects a malformed day", () => {
    const malformed = { ...hello, city: "london", day: "6 Dec" };
    expect(clientMessageSchema.safeParse(malformed).success).toBe(false);
  });

  it("joins a party by normalised code", () => {
    expect(clientMessageSchema.parse({ ...hello, party: " k7qx" })).toEqual({
      ...parsed,
      party: "K7QX",
    });
  });

  it.each([
    ["a malformed persona", "1x!"],
    ["a version-2 persona", "2m2100000100000201010000"],
  ])("joins with %s as the default", (_case, persona) => {
    const sent = { ...hello, city: "london", day: "2026-12-06", persona };
    expect(clientMessageSchema.parse(sent)).toMatchObject({ persona: defaultPersona("male") });
  });

  it.each([
    ["a missing persona", undefined],
    ["a number persona", 42],
  ])("rejects %s", (_case, persona) => {
    const sent = { ...hello, city: "london", day: "2026-12-06", persona };
    expect(clientMessageSchema.safeParse(sent).success).toBe(false);
  });

  it("rejects a city and a party together", () => {
    const both = { ...hello, city: "london", day: "2026-12-06", party: "K7QX" };
    expect(clientMessageSchema.safeParse(both).success).toBe(false);
  });

  it("rejects neither a city nor a party", () => {
    expect(clientMessageSchema.safeParse(hello).success).toBe(false);
  });

  it("rejects a district as a public city", () => {
    const district = { ...hello, city: "london-soho", day: "2026-12-06" };
    expect(clientMessageSchema.safeParse(district).success).toBe(false);
  });

  it("rejects a malformed party code", () => {
    expect(clientMessageSchema.safeParse({ ...hello, party: "K0QX" }).success).toBe(false);
  });
});

describe("partySettings", () => {
  const settings = {
    rounds: 2,
    maps: ["london-soho", "random"],
    bots: "few",
    sharedClock: null,
    locked: false,
    gps: true,
  };
  const parse = (overrides: object) =>
    clientMessageSchema.safeParse({ t: "partySettings", settings: { ...settings, ...overrides } });

  it("accepts one map per round", () => {
    expect(parse({}).success).toBe(true);
  });

  it("rejects maps that miss a round", () => {
    expect(parse({ maps: ["random"] }).success).toBe(false);
  });

  it("rejects more maps than rounds", () => {
    expect(parse({ maps: ["random", "random", "london"] }).success).toBe(false);
  });

  it("accepts optional liveEvents boolean and rejects non-booleans", () => {
    expect(parse({ liveEvents: true }).success).toBe(true);
    expect(parse({ liveEvents: false }).success).toBe(true);
    expect(parse({ liveEvents: "yes" }).success).toBe(false);
  });
});

describe("isPartyMessage", () => {
  it.each(["startParty", "backToRoom"])("flags %s", (t) => {
    expect(isPartyMessage(clientMessageSchema.parse({ t }))).toBe(true);
  });

  it("flags kick", () => {
    expect(isPartyMessage(clientMessageSchema.parse({ t: "kick", id: "guest-1" }))).toBe(true);
  });

  it.each(["useItem", "startShift"])("leaves %s alone", (t) => {
    expect(isPartyMessage(clientMessageSchema.parse({ t }))).toBe(false);
  });
});

describe("adsLoadedMessages", () => {
  const worstId = `a${"-".repeat(63)}`;
  const worst = (count: number): AdAssignment[] =>
    Array.from({ length: count }, (_, i) => [Number.MAX_SAFE_INTEGER - i, worstId]);
  const parodies = Object.values(PARODY_CREATIVES).flat();
  const london: AdAssignment[] = Array.from({ length: 274 }, (_, id) => [
    id,
    parodies[id % parodies.length]!,
  ]);
  const withinLimit = (ads: readonly AdAssignment[]) =>
    adsLoadedMessages(ads).every((message) => JSON.stringify(message).length <= MAX_MESSAGE_BYTES);

  it("keeps worst-case messages within the limit", () => {
    expect(withinLimit(worst(500))).toBe(true);
  });

  it("keeps London messages within the limit", () => {
    expect(withinLimit(london)).toBe(true);
  });

  it("keeps every entry in order", () => {
    for (const ads of [worst(500), london]) {
      expect(adsLoadedMessages(ads).flatMap((message) => message.ads)).toEqual(ads);
    }
  });

  it("packs a London city into few messages", () => {
    expect(adsLoadedMessages(london).length).toBeLessThanOrEqual(10);
  });

  it("sends messages the server accepts", () => {
    const shortest: AdAssignment[] = Array.from({ length: 300 }, () => [0, "a"]);
    for (const ads of [worst(30), london, shortest]) {
      for (const message of adsLoadedMessages(ads)) {
        expect(clientMessageSchema.safeParse(message).success).toBe(true);
      }
    }
  });

  describe("with no entries", () => {
    it("sends nothing", () => {
      expect(adsLoadedMessages([])).toEqual([]);
    });
  });
});
