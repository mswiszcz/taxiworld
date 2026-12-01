import { describe, expect, it } from "vitest";
import { formatMicros, formatPence, poundsToPence } from "./money.ts";

describe("when formatting micros", () => {
  it("formats whole pounds and pence", () => {
    expect(formatMicros(12_340_000)).toBe("£12.34");
  });

  it("rounds half a penny up", () => {
    expect(formatMicros(5_000)).toBe("£0.01");
  });

  it("rounds below half a penny down", () => {
    expect(formatMicros(4_999)).toBe("£0.00");
  });

  it("groups thousands", () => {
    expect(formatMicros(1_234_560_000)).toBe("£1,234.56");
  });

  it("prefixes negative balances with a minus", () => {
    expect(formatMicros(-1_200_000)).toBe("−£1.20");
  });

  it("drops sign when rounding to zero", () => {
    expect(formatMicros(-4_000)).toBe("£0.00");
  });
});

describe("when formatting pence", () => {
  it("pads pence to two digits", () => {
    expect(formatPence(905)).toBe("£9.05");
  });

  it("shows negative pence with a minus", () => {
    expect(formatPence(-120)).toBe("−£1.20");
  });

  it("groups thousands of pounds", () => {
    expect(formatPence(100_000)).toBe("£1,000.00");
  });
});

describe("when parsing pounds into pence", () => {
  it("accepts whole pounds", () => {
    expect(poundsToPence("20")).toBe(2000);
  });

  it("accepts one decimal place", () => {
    expect(poundsToPence("20.5")).toBe(2050);
  });

  it("accepts two decimal places", () => {
    expect(poundsToPence("0.01")).toBe(1);
  });

  it("trims surrounding whitespace", () => {
    expect(poundsToPence(" 20 ")).toBe(2000);
  });

  it("rejects more than two decimal places", () => {
    expect(poundsToPence("20.555")).toBeNull();
  });

  it("rejects negative amounts", () => {
    expect(poundsToPence("-5")).toBeNull();
  });

  it("rejects an empty input", () => {
    expect(poundsToPence("")).toBeNull();
  });

  it("rejects non-numeric input", () => {
    expect(poundsToPence("twenty")).toBeNull();
  });
});
