import { describe, expect, it } from "vitest";
import { CAR_IDS, CARS, type CarId, type ShopState } from "@taxiworld/shared";
import { cabPickerView, settledCar } from "./cabPicker.ts";

const FLOAT = CARS.float.price;

function shop(balance: number, owned: string[] = []): ShopState {
  const empty = {
    cabbie: {},
    roadster: {},
    hatch: {},
    float: {},
    tuktuk: {},
    icecream: {},
    ebike: {},
    cabrio: {},
    limo: {},
    pickup: {},
  };
  return {
    balance,
    owned: owned as ShopState["owned"],
    tuning: empty,
    cosmetics: {},
    parts: empty,
    plate: null,
    persona: null,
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
      "tuktuk",
      "icecream",
      "ebike",
      "cabrio",
      "limo",
      "pickup",
    ]);
  });

  describe("with an owned cab selected", () => {
    it("shows no buy row and plain Drive", () => {
      const picked = view("roadster", "roadster", shop(0));
      expect(picked.buyRow).toBeNull();
      expect(picked.driveLabel).toBe("Drive");
      expect(picked.driving).toBe("roadster");
    });
  });

  describe("with a locked cab selected", () => {
    it("offers to buy when affordable", () => {
      expect(view("float", "hatch", shop(FLOAT + 1)).buyRow).toEqual({
        kind: "buy",
        car: "float",
        label: `Buy · ${FLOAT}`,
      });
    });

    it("offers to buy at exactly the price", () => {
      expect(view("float", "hatch", shop(FLOAT)).buyRow).toEqual({
        kind: "buy",
        car: "float",
        label: `Buy · ${FLOAT}`,
      });
    });

    it("tells how many coins are missing", () => {
      expect(view("float", "hatch", shop(FLOAT - 150)).buyRow).toEqual({
        kind: "short",
        label: "Need 150 more Cab Coins",
      });
    });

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
      expect(picked.buyRow).toEqual({ kind: "short", label: `Need ${FLOAT} more Cab Coins` });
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
      expect(picked.buyRow).toBeNull();
    });
  });

  describe("with every cab owned", () => {
    it("shows no buy row", () => {
      const all = shop(0, ["pickup", "float", "tuktuk", "icecream", "ebike", "cabrio", "limo"]);
      expect(CAR_IDS.every((car) => view(car, "cabbie", all).buyRow === null)).toBe(true);
    });
  });
});
