import { describe, expect, it } from "vitest";
import { Riders, riderIds } from "./passengers.ts";

const CAB = 1;
const RIVAL = 2;
const RIDER = { customerId: 7, tint: "#ff3b30" };
const FRIEND = { customerId: 8, tint: "#ff3b30" };
const THIRD = { customerId: 9, tint: "#ff3b30" };
const NOBODY_JUMPING = new Set<number>();

function boarded(...passengers: (typeof RIDER)[]): Riders {
  const riders = new Riders();
  riders.board(CAB, passengers.length > 0 ? passengers : [RIDER]);
  return riders;
}

describe("riderIds", () => {
  it("is the customer alone for one stop", () => {
    expect(riderIds(7, 1)).toEqual([7]);
  });

  it("is one rider per stop", () => {
    const ids = riderIds(7, 3);
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe(7);
    expect(new Set(ids).size).toBe(3);
  });

  it("caps at three riders", () => {
    expect(riderIds(7, 9)).toHaveLength(3);
  });

  describe("with a malformed stop count", () => {
    it("keeps the customer", () => {
      expect(riderIds(7, 0)).toEqual([7]);
      expect(riderIds(7, Number.NaN)).toEqual([7]);
    });
  });
});

describe("Riders.seated", () => {
  it("seats the rider once aboard", () => {
    expect(boarded().seated(CAB, true, NOBODY_JUMPING)).toEqual([RIDER]);
  });

  it("seats every member of a group", () => {
    const riders = boarded(RIDER, FRIEND, THIRD);
    expect(riders.seated(CAB, true, NOBODY_JUMPING)).toEqual([RIDER, FRIEND, THIRD]);
  });

  it("keeps a mid-jump rider's seat free", () => {
    const riders = boarded(RIDER, FRIEND);
    expect(riders.seated(CAB, true, new Set([RIDER.customerId]))).toEqual([undefined, FRIEND]);
  });

  it("leaves the seats empty without a fare", () => {
    expect(boarded().seated(CAB, false, NOBODY_JUMPING)).toEqual([]);
  });

  it("is empty for a cab nobody boarded", () => {
    expect(new Riders().seated(CAB, true, NOBODY_JUMPING)).toEqual([]);
  });
});

describe("Riders.leave", () => {
  it("empties the cab by default", () => {
    const riders = boarded(RIDER, FRIEND);
    expect(riders.leave(CAB)).toEqual([RIDER, FRIEND]);
    expect(riders.aboard(CAB)).toBe(0);
  });

  describe("with a count", () => {
    it("lets the last boarded out first", () => {
      const riders = boarded(RIDER, FRIEND, THIRD);
      expect(riders.leave(CAB, 1)).toEqual([THIRD]);
      expect(riders.seated(CAB, true, NOBODY_JUMPING)).toEqual([RIDER, FRIEND]);
    });

    it("stops at an empty cab", () => {
      const riders = boarded(RIDER);
      expect(riders.leave(CAB, 3)).toEqual([RIDER]);
      expect(riders.aboard(CAB)).toBe(0);
    });
  });

  it("is nobody for an empty cab", () => {
    expect(new Riders().leave(CAB)).toEqual([]);
  });
});

describe("Riders.poach", () => {
  it("moves the whole group to the rival", () => {
    const riders = boarded(RIDER, FRIEND);
    expect(riders.poach(CAB, RIVAL, THIRD)).toEqual([RIDER, FRIEND]);
    expect(riders.seated(CAB, true, NOBODY_JUMPING)).toEqual([]);
    expect(riders.seated(RIVAL, true, NOBODY_JUMPING)).toEqual([RIDER, FRIEND]);
  });

  describe("without a known rider", () => {
    it("seats the fallback", () => {
      const riders = new Riders();
      riders.poach(CAB, RIVAL, THIRD);
      expect(riders.seated(RIVAL, true, NOBODY_JUMPING)).toEqual([THIRD]);
    });
  });
});

describe("Riders.clear", () => {
  it("empties every seat", () => {
    const riders = boarded();
    riders.clear();
    expect(riders.seated(CAB, true, NOBODY_JUMPING)).toEqual([]);
  });
});
