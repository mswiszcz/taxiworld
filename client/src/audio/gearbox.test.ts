import { describe, expect, it } from "vitest";
import { Gearbox } from "./gearbox.ts";

function rampTo(box: Gearbox, speed: number) {
  let note = box.update(0, 1);
  for (let s = 0; s <= speed; s += 0.01) note = box.update(s, 1);
  return note;
}

describe("Gearbox", () => {
  it("idles low in first gear", () => {
    expect(new Gearbox().update(0, 0)).toMatchObject({ gear: 1, rpm: 0, shifted: 0 });
  });

  it("climbs gears with speed", () => {
    expect(rampTo(new Gearbox(), 0.9).gear).toBe(5);
  });

  it("raises the pitch within a gear", () => {
    const box = new Gearbox();
    const low = box.update(0.05, 0).frequency;
    expect(box.update(0.14, 0).frequency).toBeGreaterThan(low);
  });

  it("drops the pitch on an upshift", () => {
    const box = new Gearbox();
    const before = box.update(0.159, 0);
    const after = box.update(0.17, 0);
    expect(after).toMatchObject({ gear: 2, shifted: 1 });
    expect(after.frequency).toBeLessThan(before.frequency);
  });

  it("revs higher under throttle", () => {
    expect(new Gearbox().update(0.05, 1).rpm).toBeGreaterThan(new Gearbox().update(0.05, 0).rpm);
  });

  describe("with speed hovering at a shift point", () => {
    it("does not hunt between gears", () => {
      const box = new Gearbox();
      rampTo(box, 0.35);
      const hunting = [0.33, 0.35, 0.33, 0.35]
        .map((speed) => box.update(speed, 0).shifted)
        .filter((shift) => shift !== 0);
      expect(hunting).toEqual([]);
    });
  });

  it("shifts down when slowing", () => {
    const box = new Gearbox();
    rampTo(box, 0.6);
    expect(box.update(0.05, 0)).toMatchObject({ gear: 1, shifted: -1 });
  });
});
