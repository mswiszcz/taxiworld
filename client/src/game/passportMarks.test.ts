import { describe, expect, it } from "vitest";
import { Passport } from "./passport.ts";
import { stampCustomers } from "./passportMarks.ts";

const LANDMARKS = [{ id: "a" }, { id: "b" }, { id: "c" }];
const PAGE = ["a", "b"];

function customer(id: number, destination: number) {
  return { id, destination };
}

function marks(
  customers: { id: number; destination: number }[],
  passport: Passport | null,
  marked = new Set<number>(),
): number[] {
  stampCustomers(marked, customers, LANDMARKS, passport);
  return [...marked].sort();
}

describe("stampCustomers", () => {
  it("when there is no passport marks nobody", () => {
    expect(marks([customer(1, 0)], null)).toEqual([]);
  });

  it("when missing marks the customer", () => {
    expect(marks([customer(1, 0)], new Passport(PAGE, []))).toEqual([1]);
  });

  it("when stamped does not mark", () => {
    const passport = new Passport(PAGE, [{ landmark: "a", gold: false }]);
    expect(marks([customer(1, 0)], passport)).toEqual([]);
  });

  it("when gold does not mark", () => {
    const passport = new Passport(PAGE, [{ landmark: "a", gold: true }]);
    expect(marks([customer(1, 0)], passport)).toEqual([]);
  });

  it("when index out of range skips", () => {
    expect(marks([customer(1, 9)], new Passport(PAGE, []))).toEqual([]);
  });

  it("when off the page does not mark", () => {
    expect(marks([customer(1, 2)], new Passport(PAGE, []))).toEqual([]);
  });

  it("when two share a missing one both marked", () => {
    const customers = [customer(1, 1), customer(2, 1)];
    expect(marks(customers, new Passport(PAGE, []))).toEqual([1, 2]);
  });

  it("with earlier marks replaces them", () => {
    expect(marks([customer(1, 0)], new Passport(PAGE, []), new Set([7]))).toEqual([1]);
  });

  it("with earlier marks and no passport empties", () => {
    expect(marks([customer(1, 0)], null, new Set([7]))).toEqual([]);
  });
});
