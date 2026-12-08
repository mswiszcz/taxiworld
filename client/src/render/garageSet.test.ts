import { describe, expect, it } from "vitest";
import { GARAGE_ITEMS, GARAGE_LAYOUT, clearOfCar, placeSet, type SetPiece } from "./garageSet.ts";
import { ROOM } from "./showroomShots.ts";

describe("placeSet", () => {
  describe("with the garage layout", () => {
    const placed = placeSet(GARAGE_LAYOUT);

    it("places every item of the set", () => {
      expect(new Set(placed.map(({ item }) => item))).toEqual(new Set(Object.keys(GARAGE_ITEMS)));
    });

    it("keeps every item out of the car zone", () => {
      expect(placed.filter((piece) => !clearOfCar(piece)).map(({ item }) => item)).toEqual([]);
    });
  });

  describe("with a piece against the east wall", () => {
    const [piece] = placeSet([{ item: "storage_rack", wall: "east", along: -2, lift: 0.5 }]);

    it("turns its front to the room", () => {
      expect(piece).toMatchObject({ z: -2, y: 0.5, turn: -Math.PI / 2, halfX: 0.5, halfZ: 1.425 });
    });

    it("stands its back off the wall", () => {
      expect(piece!.x + piece!.halfX).toBeCloseTo(ROOM.halfLength - 0.35);
    });
  });

  describe("with a deep piece mid back wall", () => {
    const layout: SetPiece[] = [{ item: "car_lift", wall: "back", along: 0 }];

    it("reaches into the car zone", () => {
      expect(clearOfCar(placeSet(layout)[0]!)).toBe(false);
    });
  });

  describe("with a deep piece in a corner", () => {
    const layout: SetPiece[] = [{ item: "car_lift", wall: "back", along: 9 }];

    it("stays clear of the car zone", () => {
      expect(clearOfCar(placeSet(layout)[0]!)).toBe(true);
    });
  });

  describe("without any pieces", () => {
    it("places nothing", () => {
      expect(placeSet([])).toEqual([]);
    });
  });
});
