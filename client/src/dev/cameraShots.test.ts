import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pointInPolygon, type CityData } from "@taxiworld/shared";
import { PROBES, parseCameraParams, type CameraShot } from "./cameraParams.ts";

const footprints = (city: string) =>
  (
    JSON.parse(
      readFileSync(new URL(`../../../shared/data/${city}.json`, import.meta.url), "utf8"),
    ) as CityData
  ).buildings.map(({ footprint }) => footprint);

describe("capture presets", () => {
  for (const shot of Object.keys(PROBES) as CameraShot[]) {
    it(`keeps ${shot} out of every building`, () => {
      const { city, x, y } = parseCameraParams(`?shot=${shot}`);
      const inside = footprints(city).flatMap((ring, i) => (pointInPolygon(x, y, ring) ? [i] : []));
      expect(inside).toEqual([]);
    });
  }
});
