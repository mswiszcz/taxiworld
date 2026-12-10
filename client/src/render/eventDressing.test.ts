import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { CityEvent } from "@taxiworld/shared";
import { FIGURE_SCALE } from "./crowd.ts";
import { eventDressing } from "./eventDressing.ts";

const PROTEST: CityEvent = {
  kind: "protest",
  street: null,
  path: [
    [0, 0],
    [24, 0],
  ],
  roadWidth: 8,
  ends: [
    { kind: "blockade", position: [0, 0], heading: 0, width: 9 },
    { kind: "blockade", position: [24, 0], heading: 0, width: 9 },
  ],
  obstacles: [],
};

describe("eventDressing", () => {
  describe("with a protest", () => {
    const { crowd, solid } = eventDressing([PROTEST], 12, () => 0);

    it("stands every marcher at the crowd scale", () => {
      expect(crowd.length).toBeGreaterThan(0);
      for (const { at } of crowd) {
        expect(new Vector3().setFromMatrixScale(at).y).toBeCloseTo(FIGURE_SCALE);
      }
    });

    it("leaves placards out of the static solid mesh and records their colours on marchers", () => {
      expect(solid).toBeUndefined();
      expect(crowd.some(({ placard }) => placard !== undefined)).toBe(true);
    });
  });
});
