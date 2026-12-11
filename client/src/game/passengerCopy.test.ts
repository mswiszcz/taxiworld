import type { PassengerKind } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import {
  bonusLabel,
  dropoffFollowUp,
  fareReadout,
  passengerLabel,
  pickupPitch,
  scareToast,
  sightToast,
} from "./passengerCopy.ts";

const money = (amount: number) => `£${amount}`;
const unknownKind = "mystery" as PassengerKind;

describe("fareReadout", () => {
  it.each([
    ["impatient", 0, 1, "Short timer, big pay"],
    ["thrill", 0, 1, "Tips doubled"],
    ["nervous", 3, 1, "Calm bonus £3"],
    ["group", 0, 2, "2 more stops"],
    ["group", 0, 1, "1 more stop"],
    ["group", 0, 0, "Last stop"],
    ["tourist", 5, 1, "Sightseeing £5"],
    ["vip", 0, 1, "Double fare. Easy to steal"],
  ] as const)("reads %s with bonus %d and %d stops left", (passenger, bonus, stopsLeft, text) => {
    expect(fareReadout({ passenger, bonus, stopsLeft }, money)).toBe(text);
  });

  describe("when the tourist has earned nothing yet", () => {
    it("reads a zero sightseeing total", () => {
      expect(fareReadout({ passenger: "tourist", bonus: 0, stopsLeft: 1 }, money)).toBe(
        "Sightseeing £0",
      );
    });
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
          { passenger: "nervous", bonus: 12, stopsLeft: 0 },
          money,
          [
            { destination: 1, passenger: "vip", stops: 1 },
            { destination: 0, passenger: "regular", stops: 1 },
          ],
          (i) => names[i],
        ),
      ).toBe("Calm bonus £12 · +2 queued · Next: VIP Big Ben");
    });
  });
});

describe("scareToast", () => {
  it("reports the calm bonus left", () => {
    expect(scareToast(4, money)).toBe("Careful! Calm bonus down to £4.");
  });

  it("reports a gone bonus when none is left", () => {
    expect(scareToast(0, money)).toBe("Your passenger is rattled. Calm bonus gone.");
  });
});

describe("sightToast", () => {
  it("names the landmark and the amount", () => {
    expect(sightToast(7, "Tower", money)).toBe("Sightseeing +£7: Tower");
  });
});

describe("bonusLabel", () => {
  it.each([
    ["nervous", "Smooth ride"],
    ["tourist", "Sightseeing"],
    ["group", "Group bonus"],
  ] as const)("labels the %s bonus", (passenger, label) => {
    expect(bonusLabel(passenger)).toBe(label);
  });

  it.each(["regular", "impatient", "thrill", "vip", unknownKind] as const)(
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
    expect(pickupPitch("thrill", 1)).toBe("Tips doubled");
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
