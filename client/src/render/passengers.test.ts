import { describe, expect, it } from "vitest";
import { PASSENGER_HIP, Riders, passengerFigure } from "./passengers.ts";

const CAB = 1;
const RIVAL = 2;
const RIDER = { customerId: 7, tint: "#ff3b30" };
const NOBODY_JUMPING = new Set<number>();

function boarded(): Riders {
  const riders = new Riders();
  riders.board(CAB, RIDER);
  return riders;
}

describe("Riders.seated", () => {
  it("seats the rider once aboard", () => {
    expect(boarded().seated(CAB, true, NOBODY_JUMPING)).toEqual(RIDER);
  });

  it("waits for the boarding jump to land", () => {
    expect(boarded().seated(CAB, true, new Set([RIDER.customerId]))).toBeUndefined();
  });

  it("leaves the seat empty without a fare", () => {
    expect(boarded().seated(CAB, false, NOBODY_JUMPING)).toBeUndefined();
  });

  it("is empty for a cab nobody boarded", () => {
    expect(new Riders().seated(CAB, true, NOBODY_JUMPING)).toBeUndefined();
  });

  describe("when the fare is dropped off", () => {
    it("empties the seat before the fare clears", () => {
      const riders = boarded();
      expect(riders.leave(CAB)).toEqual(RIDER);
      expect(riders.seated(CAB, true, NOBODY_JUMPING)).toBeUndefined();
    });
  });

  describe("when a group rider hops out mid-fare", () => {
    it("peeks the seat and keeps the rider seated", () => {
      const riders = boarded();
      expect(riders.peek(CAB)).toEqual(RIDER);
      expect(riders.seated(CAB, true, NOBODY_JUMPING)).toEqual(RIDER);
    });

    it("returns undefined to peek an empty cab", () => {
      expect(new Riders().peek(CAB)).toBeUndefined();
    });
  });

  describe("when a rival poaches the fare", () => {
    it("moves the rider to the rival", () => {
      const riders = boarded();
      riders.poach(CAB, RIVAL, { customerId: 9, tint: "#ffffff" });
      expect(riders.seated(CAB, true, NOBODY_JUMPING)).toBeUndefined();
      expect(riders.seated(RIVAL, true, NOBODY_JUMPING)).toEqual(RIDER);
    });

    it("hides the rider mid-jump", () => {
      const riders = boarded();
      riders.poach(CAB, RIVAL, RIDER);
      expect(riders.seated(RIVAL, true, new Set([RIDER.customerId]))).toBeUndefined();
    });

    it("seats the fallback for an unseen rider", () => {
      const riders = new Riders();
      const fallback = { customerId: 9, tint: "#ffffff" };
      riders.poach(CAB, RIVAL, fallback);
      expect(riders.seated(RIVAL, true, NOBODY_JUMPING)).toEqual(fallback);
    });
  });
});

describe("Riders.clear", () => {
  it("empties every seat", () => {
    const riders = boarded();
    riders.clear();
    expect(riders.seated(CAB, true, NOBODY_JUMPING)).toBeUndefined();
  });
});

describe("passengerFigure", () => {
  it("sits on its hips", () => {
    const figure = passengerFigure(RIDER);
    figure.geometry.computeBoundingBox();
    expect(figure.geometry.boundingBox!.min.y).toBeCloseTo(PASSENGER_HIP);
    figure.dispose();
  });
});
