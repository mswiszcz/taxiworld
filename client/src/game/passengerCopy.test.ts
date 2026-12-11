import type { PassengerKind } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  bonusLabel,
  dropoffFollowUp,
  fareReadout,
  passengerLabel,
  pickupPitch,
} from "./passengerCopy.ts";

const money = (amount: number) => `£${amount}`;
const unknownKind = "mystery" as PassengerKind;

describe("fareReadout", () => {
  it.each([
    ["impatient", 0, 1, "Short timer, big pay"],
    ["vip", 0, 1, "Double fare. Easy to steal"],
    ["group", 0, 2, "2 more stops"],
    ["group", 0, 1, "1 more stop"],
    ["group", 0, 0, "Last stop"],
    ["menace", 0, 1, "Smash traffic for combo & bonus"],
    ["menace", 6, 1, "Wrecking +£6"],
    ["drifter", 0, 1, "Turbo drifts stack +20% fare"],
    ["drifter", 4, 1, "Drift bonus +£4"],
  ] as const)("reads %s with bonus %d and %d stops left", (passenger, bonus, stopsLeft, text) => {
    expect(fareReadout({ passenger, bonus, stopsLeft }, money)).toBe(text);
  });

  describe("without a readout", () => {
    it.each([
      ["a regular passenger", "regular"],
      ["an unknown kind from a newer server", unknownKind],
    ] as const)("returns undefined for %s", (_, passenger) => {
      expect(fareReadout({ passenger, bonus: 9, stopsLeft: 2 }, money)).toBeUndefined();
    });
    it("appends queued passengers in the back seat", () => {
      const names = ["Tower", "Big Ben"];
      expect(
        fareReadout(
          { passenger: "regular", bonus: 0, stopsLeft: 0 },
          money,
          [{ destination: 1, passenger: "vip", stops: 1 }],
          (i) => names[i],
        ),
      ).toBe("+1 queued · Next: VIP Big Ben");
      expect(
        fareReadout(
          { passenger: "drifter", bonus: 12, stopsLeft: 0 },
          money,
          [
            { destination: 1, passenger: "vip", stops: 1 },
            { destination: 0, passenger: "regular", stops: 1 },
          ],
          (i) => names[i],
        ),
      ).toBe("Drift bonus +£12 · +2 queued · Next: VIP Big Ben");
    });
  });
});

describe("bonusLabel", () => {
  it.each([
    ["group", "Group bonus"],
    ["menace", "Wrecking bonus"],
    ["drifter", "Drift bonus"],
  ] as const)("labels the %s bonus", (passenger, label) => {
    expect(bonusLabel(passenger)).toBe(label);
  });

  it.each(["regular", "impatient", "vip", unknownKind] as const)(
    "has no label for %s",
    (passenger) => {
      expect(bonusLabel(passenger)).toBeUndefined();
    },
  );
});

describe("pickupPitch", () => {
  it("counts the drop-offs for a group", () => {
    expect(pickupPitch("group", 3)).toBe("3 drop-offs");
  });

  it("says last drop-off for a group on its final leg", () => {
    expect(pickupPitch("group", 1)).toBe("Last drop-off");
  });

  it("uses the roster pitch for other kinds", () => {
    expect(pickupPitch("drifter", 1)).toBe("Turbo drifts stack +20% fare");
  });

  it.each(["regular", unknownKind] as const)("is empty for %s", (passenger) => {
    expect(pickupPitch(passenger, 1)).toBe("");
  });
});

describe("dropoffFollowUp", () => {
  const names = ["Tower", "Abbey"];
  const landmarkName = (index: number) => names[index];

  it("resets the combo when the fare is finished", () => {
    expect(dropoffFollowUp({ stopsLeft: 0, next: null }, landmarkName)).toEqual({
      resetCombo: true,
      toast: undefined,
    });
  });

  it("names the next stop while the fare runs on", () => {
    expect(dropoffFollowUp({ stopsLeft: 1, next: 1 }, landmarkName)).toEqual({
      resetCombo: false,
      toast: "Next stop: Abbey",
    });
  });

  it("falls back to a generic name for an unnamed next stop", () => {
    expect(dropoffFollowUp({ stopsLeft: 2, next: 5 }, landmarkName)).toEqual({
      resetCombo: false,
      toast: "Next stop: the next stop",
    });
  });

  it("keeps the combo and stays quiet with a run-on fare and no next stop", () => {
    expect(dropoffFollowUp({ stopsLeft: 1, next: null }, landmarkName)).toEqual({
      resetCombo: false,
      toast: undefined,
    });
  });
});

describe("passengerLabel", () => {
  it("gives the roster label", () => {
    expect(passengerLabel("vip")).toBe("VIP");
  });

  it.each(["regular", unknownKind] as const)("is empty for %s", (passenger) => {
    expect(passengerLabel(passenger)).toBe("");
  });
});
