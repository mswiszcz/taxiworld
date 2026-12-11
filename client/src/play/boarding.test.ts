import { describe, expect, it, vi } from "vitest";
import type { CustomerView, Vec2 } from "@taxiworld/shared";
import { riderIds } from "../render/passengers.ts";
import { Boarding } from "./boarding.ts";

const CAB = 0;
const customer: CustomerView = {
  id: 2,
  x: 4,
  y: 3,
  destination: 0,
  passenger: "regular",
  stops: 1,
};
const group: CustomerView = { ...customer, id: 5, passenger: "group", stops: 3 };
const LATER = 5;

function boarding() {
  return new Boarding({
    world: { isInWater: () => false, insideBuilding: () => false, isBlocked: () => false },
    kerbSpots: ({ x, y, stops }) => riderIds(0, stops).map((_, member): Vec2 => [x + member, y]),
    cabPose: () => ({ x: 0, y: 0, heading: 0 }),
    swingDoor: vi.fn(),
  });
}

function seatedIds(target: Boarding): (number | undefined)[] {
  return target.riders.seated(CAB, true, new Set()).map((rider) => rider?.customerId);
}

describe("Boarding.board", () => {
  describe("with a group", () => {
    it("jumps every member in", () => {
      const target = boarding();
      target.board(CAB, group.id, group.stops, group, 0);
      expect(target.animate(0.01).hidden).toEqual(new Set(riderIds(group.id, 3)));
    });

    it("seats every member once landed", () => {
      const target = boarding();
      target.board(CAB, group.id, group.stops, group, 0);
      target.animate(LATER);
      expect(seatedIds(target)).toEqual(riderIds(group.id, 3));
    });

    it("leaps each member from their spot", () => {
      const target = boarding();
      target.board(CAB, group.id, group.stops, group, 0);
      const starts = target.animate(0).figures.map((figure) => figure.x);
      expect(starts).toEqual([group.x, group.x + 1, group.x + 2]);
    });
  });

  describe("without the customer in view", () => {
    it("still seats the whole group", () => {
      const target = boarding();
      target.board(CAB, group.id, group.stops, undefined, 0);
      expect(seatedIds(target)).toHaveLength(3);
    });
  });
});

describe("Boarding.clear", () => {
  describe("with a boarding jump in flight", () => {
    it("drops the jumper", () => {
      const target = boarding();
      target.board(CAB, customer.id, 1, customer, 0);
      target.clear();
      expect(target.animate(0.1)).toEqual({ figures: [], hidden: new Set() });
    });

    it("empties the seat", () => {
      const target = boarding();
      target.board(CAB, customer.id, 1, customer, 0);
      target.clear();
      expect(seatedIds(target)).toEqual([]);
    });
  });
});

describe("Boarding.alight", () => {
  describe("with stops left for the group", () => {
    it("lets one member out", () => {
      const target = boarding();
      target.board(CAB, group.id, 3, group, 0);
      target.alight(CAB, 1, 2);
      expect(target.riders.aboard(CAB)).toBe(2);
    });

    it("jumps only the leaving member", () => {
      const target = boarding();
      target.board(CAB, group.id, 3, group, 0);
      target.animate(LATER);
      target.alight(CAB, LATER, 2);
      const [, , last] = riderIds(group.id, 3);
      expect(target.animate(LATER + 0.1).hidden).toEqual(new Set([last]));
    });

    it("keeps the others in their seats", () => {
      const target = boarding();
      target.board(CAB, group.id, 3, group, 0);
      target.alight(CAB, 1, 1);
      target.alight(CAB, 2, 1);
      expect(seatedIds(target)).toEqual(riderIds(group.id, 1));
    });
  });

  describe("when the fare ends early", () => {
    it("lets the whole group out", () => {
      const target = boarding();
      target.board(CAB, group.id, 3, group, 0);
      target.alight(CAB, 1, 0);
      expect(target.riders.aboard(CAB)).toBe(0);
      expect(target.animate(1.1).figures).toHaveLength(3);
    });
  });

  describe("when the rider leaves", () => {
    it("empties the seat", () => {
      const target = boarding();
      target.board(CAB, customer.id, 1, customer, 0);
      target.alight(CAB, 1, 0);
      expect(seatedIds(target)).toEqual([]);
    });
  });

  describe("without a known rider", () => {
    it("jumps a stand-in out", () => {
      const target = boarding();
      target.alight(CAB, 1, 0);
      expect(target.animate(1.1).figures).toHaveLength(1);
    });
  });
});

describe("Boarding.poach", () => {
  it("jumps the whole group across", () => {
    const target = boarding();
    target.board(CAB, group.id, 3, group, 0);
    target.animate(LATER);
    target.poach(CAB, 1, group.id, LATER);
    expect(target.animate(LATER + 0.1).hidden).toEqual(new Set(riderIds(group.id, 3)));
  });

  it("stacks an instant yoink into a spare seat and alights the front fare first", () => {
    const target = boarding();
    const vip: CustomerView = { ...customer, id: 19, passenger: "vip", stops: 1 };
    target.board(CAB, customer.id, 1, customer, 0);
    target.board(1, vip.id, 1, vip, 0);
    target.animate(LATER);
    target.poach(1, CAB, vip.id, LATER, true);
    target.animate(LATER * 2);
    expect(seatedIds(target)).toEqual([customer.id, vip.id]);

    target.alight(CAB, LATER * 2, 1);
    expect(seatedIds(target)).toEqual([vip.id]);
  });

  it("removes only the poached fare from a stacked victim", () => {
    const target = boarding();
    const vip: CustomerView = { ...customer, id: 19, passenger: "vip", stops: 1 };
    target.board(1, customer.id, 1, customer, 0);
    target.board(2, vip.id, 1, vip, 0);
    target.animate(LATER);
    target.poach(2, 1, vip.id, LATER, true);
    target.animate(LATER * 2);
    target.poach(1, CAB, vip.id, LATER * 2, true);
    target.animate(LATER * 3);
    expect(target.riders.seated(1, true, new Set()).map((r) => r?.customerId)).toEqual([
      customer.id,
    ]);
    expect(seatedIds(target)).toEqual([vip.id]);
  });
});

describe("Boarding tour hop-on / hop-off", () => {
  it("animates leaping cyan jumpers with negative synthetic IDs that never hide positive kerb customers", () => {
    const target = boarding();
    target.tourHopOn(CAB, [10, 4], 1);
    const mid = target.animate(1.2);
    expect(mid.figures).toHaveLength(1);
    expect(mid.figures[0]?.tint).toBe("#06b6d4");
    expect(mid.figures[0]!.id).toBeLessThan(0);
    expect(mid.hidden.has(customer.id)).toBe(false);

    target.tourHopOff(CAB, 6, 2);
    const out = target.animate(2.2);
    expect(out.figures).toHaveLength(4); // capped at 4 simultaneous leaping disembark jumpers
    expect(out.figures.every((f) => f.tint === "#06b6d4" && f.id < 0)).toBe(true);
  });
});
