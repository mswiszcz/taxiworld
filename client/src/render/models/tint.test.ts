import { BoxGeometry } from "three";
import { describe, expect, it } from "vitest";
import { fixtureTrafficCar } from "./testTraffic.ts";
import { bakeTinted } from "./tint.ts";

const BODY_VERTICES = new BoxGeometry().getAttribute("position").count;

function wheelMarks(): number[] {
  return Array.from(bakeTinted(fixtureTrafficCar("x")).getAttribute("wheel").array);
}

describe("bakeTinted wheel marks", () => {
  it("marks every wheel vertex", () => {
    const wheels = wheelMarks().slice(BODY_VERTICES);
    expect(wheels.length).toBeGreaterThan(0);
    expect(new Set(wheels)).toEqual(new Set([1]));
  });

  it("leaves the body unmarked", () => {
    expect(new Set(wheelMarks().slice(0, BODY_VERTICES))).toEqual(new Set([0]));
  });
});
