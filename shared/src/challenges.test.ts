import { describe, expect, it } from "vitest";
import {
  activeChallenges,
  advanceGoal,
  DAILY_CHALLENGES,
  emptyShiftStats,
  type Goal,
  MISSIONS,
  periodEnd,
  periodKey,
  pickMission,
  WEEKLY_CHALLENGES,
} from "./challenges.ts";

const MONDAY = new Date("2026-11-23T12:00:00Z");

function goal(overrides: Partial<Goal>): Goal {
  return {
    id: "t-1",
    text: "test",
    stat: "fares",
    target: 1,
    reward: 1,
    scope: "shift",
    ...overrides,
  };
}

describe("emptyShiftStats", () => {
  it("returns zeroed stats", () => {
    expect(Object.values(emptyShiftStats()).every((value) => value === 0)).toBe(true);
  });

  it("returns a new object on every call", () => {
    const first = emptyShiftStats();
    first.fares = 5;
    expect(emptyShiftStats().fares).toBe(0);
  });
});

describe("periodKey", () => {
  it("keys a day by its UTC date", () => {
    expect(periodKey("day", MONDAY)).toBe("d2026-11-23");
  });

  it("keys a week by its ISO week", () => {
    expect(periodKey("week", MONDAY)).toBe("w2026-W48");
  });

  it("keys the week of a Sunday night UTC before the Monday that follows", () => {
    expect(periodKey("week", new Date("2026-11-22T23:59:00Z"))).toBe("w2026-W47");
    expect(periodKey("week", new Date("2026-11-23T00:00:00Z"))).toBe("w2026-W48");
  });

  it("assigns early January days to the last ISO week of the previous year", () => {
    expect(periodKey("week", new Date("2027-01-01T10:00:00Z"))).toBe("w2026-W53");
  });

  it("keys days by UTC date even when local time differs", () => {
    expect(periodKey("day", new Date("2026-11-22T23:30:00Z"))).toBe("d2026-11-22");
  });
});

describe("periodEnd", () => {
  it("ends a day at the next UTC midnight", () => {
    expect(periodEnd("day", new Date("2026-11-23T15:00:00Z"))).toEqual(
      new Date("2026-11-24T00:00:00Z"),
    );
  });

  it("ends a week at the next Monday UTC midnight", () => {
    expect(periodEnd("week", MONDAY)).toEqual(new Date("2026-11-30T00:00:00Z"));
  });

  it("ends the week of a Sunday at that Monday midnight", () => {
    expect(periodEnd("week", new Date("2026-11-22T23:59:00Z"))).toEqual(
      new Date("2026-11-23T00:00:00Z"),
    );
  });
});

describe("activeChallenges", () => {
  it("picks three distinct goals for a day", () => {
    const active = activeChallenges("day", MONDAY);
    expect(active).toHaveLength(3);
    expect(new Set(active.map((g) => g.id)).size).toBe(3);
  });

  it("picks goals from the daily pool for a day", () => {
    for (const g of activeChallenges("day", MONDAY)) expect(DAILY_CHALLENGES).toContain(g);
  });

  it("picks goals from the weekly pool for a week", () => {
    for (const g of activeChallenges("week", MONDAY)) expect(WEEKLY_CHALLENGES).toContain(g);
  });

  it("returns the same goals for the same period", () => {
    expect(activeChallenges("day", MONDAY)).toEqual(activeChallenges("day", MONDAY));
  });

  it("returns the same goals for every moment of a period", () => {
    expect(activeChallenges("day", new Date("2026-11-23T00:01:00Z"))).toEqual(
      activeChallenges("day", new Date("2026-11-23T23:59:00Z")),
    );
  });

  it("changes the set of goals across consecutive days", () => {
    const sets = new Set<string>();
    for (let offset = 0; offset < 14; offset++) {
      const at = new Date(MONDAY.getTime() + offset * 86_400_000);
      sets.add(
        activeChallenges("day", at)
          .map((g) => g.id)
          .join("|"),
      );
    }
    expect(sets.size).toBeGreaterThanOrEqual(2);
  });
});

describe("pickMission", () => {
  it("returns the same mission for the same seed", () => {
    expect(pickMission(42)).toEqual(pickMission(42));
  });

  it("returns a mission from the pool for a negative seed", () => {
    expect(MISSIONS).toContainEqual(pickMission(-17));
  });

  it("returns a mission from the pool for a fractional seed", () => {
    expect(MISSIONS).toContainEqual(pickMission(3.75));
  });

  it("returns a mission for a seed beyond the pool length", () => {
    expect(MISSIONS).toContainEqual(pickMission(1_000_003));
  });
});

describe("advanceGoal", () => {
  it("adds the shift stat to the total for a total goal", () => {
    const shift = { ...emptyShiftStats(), fares: 4 };
    expect(advanceGoal(goal({ scope: "total", stat: "fares" }), 10, shift)).toBe(14);
  });

  it("keeps the best single shift for a shift goal", () => {
    const shift = { ...emptyShiftStats(), fares: 4 };
    expect(advanceGoal(goal({ scope: "shift", stat: "fares" }), 6, shift)).toBe(6);
    expect(advanceGoal(goal({ scope: "shift", stat: "fares" }), 2, shift)).toBe(4);
  });

  it("rounds progress to two decimals", () => {
    const shift = { ...emptyShiftStats(), tipMoney: 0.1 };
    expect(advanceGoal(goal({ scope: "total", stat: "tipMoney" }), 0.2, shift)).toBe(0.3);
  });
});
