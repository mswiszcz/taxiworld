import { describe, expect, it } from "vitest";
import { CAR_IDS, CARS, EMPTY_PROGRESS, type CarId, type ShopState } from "@taxiworld/shared";
import { cabPickerView, settledCar } from "./cabPicker.ts";

function shop(balance: number, owned: string[] = []): ShopState {
  const empty = {
    cabbie: {},
    roadster: {},
    cruiser: {},
    hatch: {},
    float: {},
    cart: {},
    tuktuk: {},
    icecream: {},
    ecar: {},
    cabrio: {},
    limo: {},
    pickup: {},
  };
  return {
    balance,
    owned: owned as ShopState["owned"],
    tuning: empty,
    cosmetics: empty,
    parts: empty,
    plate: null,
    persona: null,
    progress: EMPTY_PROGRESS,
  };
}

function view(selected: CarId, driving: CarId, state: ShopState | null) {
  return cabPickerView({ selected, driving, shop: state });
}

describe("settledCar", () => {
  it("keeps a free cab", () => {
    expect(settledCar("roadster", null)).toBe("roadster");
  });

  it("keeps an owned paid cab", () => {
    expect(settledCar("pickup", shop(0, ["pickup"]))).toBe("pickup");
  });

  describe("without ownership of a paid cab", () => {
    it("falls back to the first cab", () => {
      expect(settledCar("pickup", shop(5000))).toBe(CAR_IDS[0]);
    });

    it("falls back when the shop failed", () => {
      expect(settledCar("pickup", null)).toBe(CAR_IDS[0]);
    });
  });
});

describe("cabPickerView", () => {
  it("lists every cab with lock state", () => {
    const options = view("cabbie", "cabbie", shop(0, ["float"])).options;
    expect(options.map((option) => option.car)).toEqual(CAR_IDS);
    expect(options.filter((option) => !option.owned).map((option) => option.car)).toEqual([
      "cart",
      "tuktuk",
      "icecream",
      "ecar",
      "cabrio",
      "limo",
      "pickup",
    ]);
  });

  describe("with an owned cab selected", () => {
    it("says plain Drive", () => {
      const picked = view("roadster", "roadster", shop(0));
      expect(picked.driveLabel).toBe("Drive");
      expect(picked.driving).toBe("roadster");
    });
  });

  describe("with a locked cab selected", () => {
    it("drives the owned cab and names it", () => {
      const picked = view("float", "hatch", shop(0));
      expect(picked.selected).toBe("float");
      expect(picked.driving).toBe("hatch");
      expect(picked.driveLabel).toBe(`Drive the ${CARS.hatch.name}`);
    });
  });

  describe("without a shop state", () => {
    it("counts paid cabs as locked at 0", () => {
      const picked = view("float", "cabbie", null);
      expect(picked.options.find((option) => option.car === "float")?.owned).toBe(false);
    });

    it("never drives an unconfirmed paid cab", () => {
      const picked = view("pickup", "pickup", null);
      expect(picked.selected).toBe("pickup");
      expect(picked.driving).toBe(CAR_IDS[0]);
      expect(picked.driveLabel).toBe(`Drive the ${CARS[CAR_IDS[0]].name}`);
    });
  });

  describe("with an owned paid cab stored", () => {
    it("drives it", () => {
      const picked = view("pickup", "pickup", shop(0, ["pickup"]));
      expect(picked.driving).toBe("pickup");
    });
  });

  describe("with an owned cab shown and another driven", () => {
    it("names the driven cab", () => {
      const picked = view("float", "hatch", shop(0, ["float"]));
      expect(picked.driveLabel).toBe(`Drive the ${CARS.hatch.name}`);
    });
  });
});
