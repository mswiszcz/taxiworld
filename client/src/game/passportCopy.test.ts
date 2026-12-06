import { describe, expect, it } from "vitest";
import { resultsPassportLine, stampLine } from "./passportCopy.ts";

const TOTAL = 50;

describe("stampLine", () => {
  describe("when a plain stamp lands", () => {
    it("names a new stamp with the count", () => {
      expect(
        stampLine(
          "stamp",
          "Big Ben",
          10,
          { stamped: 11, gold: 4 },
          { stamped: 12, gold: 4 },
          TOTAL,
        ),
      ).toBe("NEW STAMP · Big Ben · +10 coins · 12/50");
    });
  });

  describe("when a gold stamp lands", () => {
    it("names a gold stamp with the count", () => {
      expect(
        stampLine("gold", "Big Ben", 20, { stamped: 11, gold: 4 }, { stamped: 12, gold: 5 }, TOTAL),
      ).toBe("GOLD STAMP · Big Ben · +20 coins · 12/50");
    });
  });

  describe("when a stamp completes the page", () => {
    it("names the passport complete", () => {
      expect(
        stampLine("stamp", "X", 160, { stamped: 49, gold: 3 }, { stamped: 50, gold: 3 }, TOTAL),
      ).toBe("PASSPORT COMPLETE · +160 coins · 50/50");
    });
  });

  describe("when a gold stamp makes every stamp gold", () => {
    it("names all gold", () => {
      expect(
        stampLine("gold", "X", 310, { stamped: 50, gold: 49 }, { stamped: 50, gold: 50 }, TOTAL),
      ).toBe("ALL GOLD · +310 coins · 50/50");
    });
  });

  describe("when a stamp completes both pages at once", () => {
    it("prefers all gold over complete", () => {
      expect(
        stampLine("gold", "X", 310, { stamped: 49, gold: 49 }, { stamped: 50, gold: 50 }, TOTAL),
      ).toBe("ALL GOLD · +310 coins · 50/50");
    });
  });

  describe("when a gold upgrade lands on a complete page", () => {
    it("falls back to a gold stamp line", () => {
      expect(
        stampLine("gold", "X", 20, { stamped: 50, gold: 10 }, { stamped: 50, gold: 11 }, TOTAL),
      ).toBe("GOLD STAMP · X · +20 coins · 50/50");
    });
  });
});

describe("resultsPassportLine", () => {
  const shift = { stamped: 12, total: TOTAL, fresh: 0, gold: 0, coins: 0 };

  describe("without new or gold stamps", () => {
    it("returns no line", () => {
      expect(resultsPassportLine(shift)).toBeUndefined();
    });
  });

  describe("when the shift added new and gold stamps", () => {
    it("lists both counts", () => {
      expect(resultsPassportLine({ ...shift, fresh: 2, gold: 1 })).toBe(
        "Passport 12/50 · +2 new · 1 gold",
      );
    });
  });

  describe("when the shift added only new stamps", () => {
    it("lists the new stamps", () => {
      expect(resultsPassportLine({ ...shift, fresh: 1 })).toBe("Passport 12/50 · +1 new");
    });
  });

  describe("when the shift added only gold", () => {
    it("lists the gold stamps", () => {
      expect(resultsPassportLine({ ...shift, gold: 2 })).toBe("Passport 12/50 · 2 gold");
    });
  });

  describe("with stamp coins", () => {
    it("ends with the new stamps' coins", () => {
      expect(resultsPassportLine({ ...shift, fresh: 3, coins: 30 })).toBe(
        "Passport 12/50 · +3 new · +30 coins",
      );
    });

    it("ends with the coins after gold", () => {
      expect(resultsPassportLine({ ...shift, fresh: 3, gold: 1, coins: 40 })).toBe(
        "Passport 12/50 · +3 new · 1 gold · +40 coins",
      );
    });

    it("ends with the page bonus coins", () => {
      expect(resultsPassportLine({ ...shift, stamped: 50, gold: 1, coins: 310 })).toBe(
        "Passport 50/50 · 1 gold · +310 coins",
      );
    });
  });
});
