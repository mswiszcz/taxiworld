import type { PassengerKind } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  CalloutQueue,
  clockBonusLabel,
  countUp,
  dropoffBreakdown,
  fareQuote,
  resultsDone,
  resultsReveal,
  tickToward,
  type DropoffResult,
} from "./presentation.ts";

describe("tickToward", () => {
  it("climbs towards a higher amount", () => {
    const shown = tickToward(10, 11, 0.016);
    expect(shown).toBeGreaterThan(10);
    expect(shown).toBeLessThan(11);
  });

  it("never passes the target", () => {
    expect(tickToward(10, 10.2, 1)).toBe(10.2);
  });

  it("keeps a small gap moving", () => {
    expect(tickToward(10, 10.01, 0.016)).toBeGreaterThan(10.005);
  });

  describe("when the amount drops", () => {
    it("snaps down at once", () => {
      expect(tickToward(50, 0, 0.016)).toBe(0);
    });
  });
});

describe("countUp", () => {
  it("starts at zero", () => {
    expect(countUp(12.4, 0, 1)).toBe(0);
  });

  it("runs ahead early (ease out)", () => {
    expect(countUp(100, 0.5, 1)).toBeGreaterThan(50);
  });

  it("lands exactly on the target", () => {
    expect(countUp(12.4, 1, 1)).toBe(12.4);
  });

  describe("without a duration", () => {
    it("shows the target at once", () => {
      expect(countUp(7, 0, 0)).toBe(7);
    });
  });
});

describe("fareQuote", () => {
  it("adds the distance rate to the base for a regular passenger", () => {
    expect(fareQuote([0, 0], [300, 400], "regular")).toBeCloseTo(15);
  });

  it("multiplies an impatient passenger's fare by 2.5", () => {
    expect(fareQuote([0, 0], [300, 400], "impatient")).toBeCloseTo(37.5);
  });

  it("doubles a VIP passenger's fare", () => {
    expect(fareQuote([0, 0], [300, 400], "vip")).toBeCloseTo(30);
  });
});

function dropoff(overrides: Partial<DropoffResult> = {}): DropoffResult {
  return {
    rating: "normal",
    earned: 10,
    timeBonus: 0,
    passenger: "regular",
    tips: 0,
    bonus: 0,
    stopsLeft: 0,
    next: null,
    landmark: 0,
    ...overrides,
  };
}

describe("dropoffBreakdown", () => {
  it("splits style tips out of the fare", () => {
    const breakdown = dropoffBreakdown(
      dropoff({ rating: "speedy", earned: 14, timeBonus: 5, tips: 4 }),
    );
    expect(breakdown.rows).toEqual([
      { label: "Fare", amount: 10, unit: "money" },
      { label: "Style tips", amount: 4, unit: "money" },
      { label: "Time bonus", amount: 5, unit: "seconds" },
    ]);
    expect(breakdown.total).toBe(14);
  });

  describe("without tips or bonus", () => {
    it("lists only the fare", () => {
      expect(dropoffBreakdown(dropoff({ rating: "slow", earned: 9 })).rows).toHaveLength(1);
    });
  });

  describe("with a Drift Sensei or Wrecking Crew bonus", () => {
    it("shows the Drift bonus row and keeps fare, tips and bonus equal to gross", () => {
      const breakdown = dropoffBreakdown(
        dropoff({ earned: 20, passenger: "drifter", tips: 0, bonus: 6 }),
      );
      expect(breakdown.rows).toEqual([
        { label: "Fare", amount: 14, unit: "money" },
        { label: "Drift bonus", amount: 6, unit: "money" },
      ]);
      expect(breakdown.rows.reduce((sum, row) => sum + row.amount, 0)).toBe(20);
    });

    it("shows the Wrecking bonus row for Wrecking Crew", () => {
      const breakdown = dropoffBreakdown(
        dropoff({ earned: 22, passenger: "menace", tips: 2, bonus: 6 }),
      );
      expect(breakdown.rows).toEqual([
        { label: "Fare", amount: 14, unit: "money" },
        { label: "Style tips", amount: 2, unit: "money" },
        { label: "Wrecking bonus", amount: 6, unit: "money" },
      ]);
    });
  });

  describe("with a group's last leg", () => {
    it("labels the bonus as a group bonus", () => {
      const breakdown = dropoffBreakdown(
        dropoff({ earned: 20, passenger: "group", bonus: 8, stopsLeft: 0 }),
      );
      expect(breakdown.rows).toContainEqual({ label: "Group bonus", amount: 8, unit: "money" });
    });
  });

  describe("with a bonus larger than the gross", () => {
    it("clamps the bonus to what was earned", () => {
      const breakdown = dropoffBreakdown(dropoff({ earned: 6, passenger: "drifter", bonus: 9 }));
      expect(breakdown.rows).toEqual([
        { label: "Fare", amount: 0, unit: "money" },
        { label: "Drift bonus", amount: 6, unit: "money" },
      ]);
    });
  });

  describe("with a kind that has no bonus row", () => {
    it("keeps the bonus inside the fare", () => {
      const breakdown = dropoffBreakdown(
        dropoff({ earned: 9, passenger: "mystery" as PassengerKind, bonus: 4 }),
      );
      expect(breakdown.rows).toEqual([{ label: "Fare", amount: 9, unit: "money" }]);
    });
  });

  describe("with tips above the total", () => {
    it("never shows a negative fare", () => {
      const [fare] = dropoffBreakdown(dropoff({ earned: 6, timeBonus: 2, tips: 9 })).rows;
      expect(fare!.amount).toBe(0);
    });
  });

  describe("with live event and combo multipliers", () => {
    it("carries event, role, and comboMult onto the breakdown", () => {
      const breakdown = dropoffBreakdown(
        dropoff({ earned: 90, event: "museumHeist", role: "arrested", comboMult: 1.3 }),
      );
      expect(breakdown.event).toBe("museumHeist");
      expect(breakdown.role).toBe("arrested");
      expect(breakdown.comboMult).toBe(1.3);
    });

    it("labels the hotPotato jackpot row even for a vip passenger", () => {
      const breakdown = dropoffBreakdown(
        dropoff({
          earned: 180,
          passenger: "vip",
          bonus: 100,
          event: "hotPotato",
          role: "hotPotato",
        }),
      );
      expect(breakdown.rows).toEqual([
        { label: "Fare", amount: 80, unit: "money" },
        { label: "Hot Potato Jackpot", amount: 100, unit: "money" },
      ]);
    });

    it("splits Reunion Bonus out from Hot Potato Jackpot when both targets are delivered together", () => {
      const breakdown = dropoffBreakdown(
        dropoff({
          earned: 410,
          passenger: "vip",
          bonus: 250,
          reunionBonus: 150,
          event: "hotPotato",
          role: "hotPotato",
        }),
      );
      expect(breakdown.reunionBonus).toBe(150);
      expect(breakdown.rows).toEqual([
        { label: "Fare", amount: 160, unit: "money" },
        { label: "Hot Potato Jackpot", amount: 100, unit: "money" },
        { label: "Reunion Bonus", amount: 150, unit: "money" },
      ]);
    });
  });
});

describe("CalloutQueue", () => {
  const callout = (name: string, priority = 1, seconds = 2) => ({ name, priority, seconds });

  it("shows a callout at once", () => {
    const queue = new CalloutQueue<ReturnType<typeof callout>>();
    queue.push(callout("pickup"), 0);
    expect(queue.current(0.1)?.callout.name).toBe("pickup");
  });

  it("forgets a callout once it ends", () => {
    const queue = new CalloutQueue<ReturnType<typeof callout>>();
    queue.push(callout("pickup"), 0);
    expect(queue.current(2.1)).toBeUndefined();
  });

  describe("with equal priority", () => {
    it("waits for the current one to end", () => {
      const queue = new CalloutQueue<ReturnType<typeof callout>>();
      queue.push(callout("first"), 0);
      queue.push(callout("second"), 0.5);
      expect(queue.current(1)?.callout.name).toBe("first");
      expect(queue.current(2.2)).toMatchObject({ callout: { name: "second" }, started: 2.2 });
    });

    it("drops the oldest when too many wait", () => {
      const queue = new CalloutQueue<ReturnType<typeof callout>>();
      for (const name of ["a", "b", "c", "d"]) queue.push(callout(name), 0);
      expect(queue.current(2.1)?.callout.name).toBe("c");
    });
  });

  describe("with higher priority", () => {
    it("interrupts the current callout", () => {
      const queue = new CalloutQueue<ReturnType<typeof callout>>();
      queue.push(callout("pickup"), 0);
      queue.push(callout("dropoff", 2), 0.5);
      expect(queue.current(0.6)?.callout.name).toBe("dropoff");
    });
  });

  it("gives each showing a new id", () => {
    const queue = new CalloutQueue<ReturnType<typeof callout>>();
    queue.push(callout("a"), 0);
    const first = queue.current(0)!.id;
    queue.push(callout("b", 3), 0.1);
    expect(queue.current(0.1)!.id).not.toBe(first);
  });
});

describe("resultsReveal", () => {
  it("reveals money before the grade", () => {
    expect(resultsReveal("money", 0.5).shown).toBe(true);
    expect(resultsReveal("grade", 0.5).shown).toBe(false);
  });

  it("counts money up over time", () => {
    expect(resultsReveal("money", 0.9).progress).toBeGreaterThan(0);
    expect(resultsReveal("money", 0.9).progress).toBeLessThan(1);
  });

  it("slams the grade in one go", () => {
    expect(resultsReveal("grade", 2)).toEqual({ shown: true, progress: 1 });
  });

  it("finishes within three seconds", () => {
    expect(resultsDone(3)).toBe(true);
    expect(resultsDone(1)).toBe(false);
  });
});

describe("clockBonusLabel", () => {
  describe("with time gained", () => {
    it("shows whole seconds plainly", () => {
      expect(clockBonusLabel(3)).toBe("+3s");
    });

    it("keeps a half second", () => {
      expect(clockBonusLabel(7.5)).toBe("+7.5s");
    });

    it("rounds to a tenth", () => {
      expect(clockBonusLabel(3.75)).toBe("+3.8s");
    });
  });

  describe("without time gained", () => {
    it("shows nothing for zero", () => {
      expect(clockBonusLabel(0)).toBeUndefined();
    });

    it("shows nothing for lost time", () => {
      expect(clockBonusLabel(-5)).toBeUndefined();
    });

    it("shows nothing below a tenth", () => {
      expect(clockBonusLabel(0.04)).toBeUndefined();
    });

    it("shows nothing for a broken value", () => {
      expect(clockBonusLabel(Number.NaN)).toBeUndefined();
    });
  });
});
