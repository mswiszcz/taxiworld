import { describe, expect, it, vi } from "vitest";
import type { CustomerView } from "@taxiworld/shared";
import { Boarding } from "./boarding.ts";

const CAB = 0;
const customer: CustomerView = {
  id: 2,
  x: 4,
  y: 3,
  color: "lime",
  destination: 0,
  passenger: "regular",
  stops: 1,
};

function boarding() {
  return new Boarding({
    world: { isInWater: () => false, insideBuilding: () => false, isBlocked: () => false },
    kerbPoint: ({ x, y }) => [x, y],
    cabPose: () => ({ x: 0, y: 0, heading: 0 }),
    swingDoor: vi.fn(),
  });
}

describe("Boarding.clear", () => {
  describe("with a boarding jump in flight", () => {
    it("drops the jumper", () => {
      const target = boarding();
      target.board(CAB, customer.id, customer, 0);
      target.clear();
      expect(target.animate(0.1)).toEqual({ figures: [], hidden: new Set() });
    });

    it("empties the seat", () => {
      const target = boarding();
      target.board(CAB, customer.id, customer, 0);
      target.clear();
      expect(target.riders.seated(CAB, true, new Set())).toBeUndefined();
    });
  });
});

describe("Boarding.alight", () => {
  describe("when the rider stays for another stop", () => {
    it("keeps the rider seated", () => {
      const target = boarding();
      target.board(CAB, customer.id, customer, 0);
      target.alight(CAB, 1, true);
      expect(target.riders.seated(CAB, true, new Set())?.customerId).toBe(customer.id);
    });

    it("jumps a stand-in, not the rider", () => {
      const target = boarding();
      target.board(CAB, customer.id, customer, 0);
      target.alight(CAB, 1, true);
      expect(target.animate(1.1).hidden.has(customer.id)).toBe(false);
    });
  });

  describe("when the rider leaves", () => {
    it("empties the seat", () => {
      const target = boarding();
      target.board(CAB, customer.id, customer, 0);
      target.alight(CAB, 1, false);
      expect(target.riders.seated(CAB, true, new Set())).toBeUndefined();
    });
  });
});
