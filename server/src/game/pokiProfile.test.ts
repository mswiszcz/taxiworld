import { defaultPersona } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { InMemoryPartyStore, applyPokiShiftUpdate, sanitizePokiProfile } from "./pokiProfile.ts";

describe("sanitizePokiProfile", () => {
  it("accepts valid profile and filters invalid tuning/cosmetics/plates", () => {
    const cab = sanitizePokiProfile(
      {
        id: "poki-12345678",
        name: "AceCab_1",
        rep: 250,
        loadout: {
          tuning: { engine: "torqueCam", suspension: "forgedPart" },
          cosmetics: {
            paint: "paintRacingGreen",
            spoiler: "spoilerWing",
            horn: "paintRacingGreen",
          },
          plate: "BAD PLATE!!!",
        },
        passport: [{ landmark: "big-ben", gold: true }],
        firstShiftEligible: true,
        coinBoostShifts: 2,
        startItem: "juggernaut",
      },
      "cabbie",
      defaultPersona("male"),
      "hackney",
    );
    expect(cab).not.toBeNull();
    expect(cab!.loadout.tuning).toEqual({ engine: "torqueCam" });
    expect(cab!.loadout.cosmetics).toEqual({ paint: "paintRacingGreen", spoiler: "spoilerWing" });
    expect(cab!.loadout.plate).toBeUndefined();
    expect(cab!.rep).toBe(250);
    expect(cab!.startItem).toBe("juggernaut");
  });

  it("rejects offensive or malformed names", () => {
    const base = {
      id: "poki-12345678",
      rep: 0,
      loadout: { tuning: {}, cosmetics: {} },
      passport: [],
      firstShiftEligible: false,
      coinBoostShifts: 0,
    };
    expect(
      sanitizePokiProfile(
        { ...base, name: "fuckyou" },
        "cabbie",
        defaultPersona("male"),
        undefined,
      ),
    ).toBeNull();
    expect(
      sanitizePokiProfile({ ...base, name: "a" }, "cabbie", defaultPersona("male"), undefined),
    ).toBeNull();
  });

  it("updates cab profile on shift requeue", () => {
    const cab = sanitizePokiProfile(
      {
        id: "poki-12345678",
        name: "AceCab_1",
        rep: 0,
        loadout: { tuning: {}, cosmetics: {} },
        passport: [],
        firstShiftEligible: true,
        coinBoostShifts: 0,
      },
      "cabbie",
      defaultPersona("male"),
      undefined,
    )!;
    const next = applyPokiShiftUpdate(cab, {
      rep: 400,
      loadout: { tuning: {}, cosmetics: {}, plate: "CAB1" },
      passport: [{ landmark: "big-ben", gold: false }],
      firstShiftEligible: false,
      coinBoostShifts: 1,
      startItem: "freezeClock",
    });
    expect(next.rep).toBe(400);
    expect(next.loadout.plate).toBe("CAB1");
    expect(next.startItem).toBe("freezeClock");
    expect(next.coinBoostShifts).toBe(1);
  });
});

describe("InMemoryPartyStore", () => {
  it("creates, loads, touches, and expires party records", async () => {
    let now = 1000;
    const store = new InMemoryPartyStore(() => now);
    const record = {
      code: "K7QX",
      hostId: "poki-1",
      node: "local",
      phase: "room" as const,
      settings: {
        rounds: 1,
        maps: ["london" as const],
        bots: "few" as const,
        sharedClock: null,
        locked: false,
        gps: true,
      },
      round: null,
      members: [],
      kicked: [],
      createdAt: now,
    };
    expect(await store.create(record)).toBe(true);
    expect(await store.create(record)).toBe(false);
    expect(await store.load("K7QX")).toMatchObject({ code: "K7QX" });
    now += 601_000;
    expect(await store.load("K7QX")).toBeNull();
  });
});
