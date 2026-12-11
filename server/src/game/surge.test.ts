import { SURGE } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { buildTestCity, buildTestRuntime } from "../test/fixtures.ts";
import { FIRST_SURGE_SECONDS, SurgeDirector } from "./surge.ts";

describe("SurgeDirector", () => {
  it("activates at FIRST_SURGE_SECONDS and cycles without repeating when multiple hotspots exist", () => {
    const runtime = buildTestRuntime();
    const director = new SurgeDirector(runtime, true, () => 0);

    director.step(FIRST_SURGE_SECONDS - 1);
    expect(director.active(FIRST_SURGE_SECONDS - 1)).toBeNull();

    director.step(FIRST_SURGE_SECONDS);
    const first = director.active(FIRST_SURGE_SECONDS);
    expect(first).not.toBeNull();
    expect(first!.remaining).toBeCloseTo(SURGE.durationSeconds);

    const endFirst = FIRST_SURGE_SECONDS + SURGE.durationSeconds;
    director.step(endFirst);
    expect(director.active(endFirst)).toBeNull();

    const secondAt = FIRST_SURGE_SECONDS + SURGE.intervalSeconds;
    director.step(secondAt);
    const second = director.active(secondAt);
    expect(second).not.toBeNull();
    if (runtime.data.landmarks.length > 1) {
      expect(second!.landmark).not.toBe(first!.landmark);
    }
  });

  it("stays disabled in party mode", () => {
    const runtime = buildTestRuntime();
    const director = new SurgeDirector(runtime, false, () => 0);
    director.step(FIRST_SURGE_SECONDS);
    expect(director.active(FIRST_SURGE_SECONDS)).toBeNull();
  });

  it("detects positions within SURGE.radius", () => {
    const city = buildTestCity();
    const director = new SurgeDirector(
      {
        data: city,
        dropoffs: city.landmarks.map((l) => l.position),
        hotspots: [city.landmarks[0]!.id],
      },
      true,
      () => 0,
    );
    director.step(FIRST_SURGE_SECONDS);
    const active = director.active(FIRST_SURGE_SECONDS)!;
    expect(director.inSurge(active.position, FIRST_SURGE_SECONDS)).toBe(true);
    expect(
      director.inSurge(
        [active.position[0] + SURGE.radius + 5, active.position[1]],
        FIRST_SURGE_SECONDS,
      ),
    ).toBe(false);
  });

  it("triggers Rush Hour Finale at finaleAtSeconds using pickLandmark and resets cleanly", () => {
    const runtime = buildTestRuntime();
    const director = new SurgeDirector(runtime, true, () => 0, {
      finaleAtSeconds: 150,
      finaleDurationSeconds: 30,
      pickLandmark: (kind) => (kind === "finale" ? 1 : 0),
    });

    director.step(149);
    expect(director.active(149)?.finale).toBeUndefined();

    director.step(150);
    const finale = director.active(150);
    expect(finale).not.toBeNull();
    expect(finale!.landmark).toBe(1);
    expect(finale!.finale).toBe(true);
    expect(finale!.mega).toBe(false);
    expect(finale!.remaining).toBeCloseTo(30);

    director.reset(180);
    expect(director.active(180)).toBeNull();
    director.step(180 + 150);
    expect(director.active(180 + 150)?.finale).toBe(true);
  });
});
