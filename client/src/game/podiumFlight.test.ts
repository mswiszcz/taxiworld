import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  ZERO_PODIUM_FLIGHT_FX,
  createPodiumStreetFlight,
  podiumWorldCameraPose,
} from "./podiumFlight.ts";
import { podiumCameraFrame, resolvePodiumAnchor } from "./podiumLayout.ts";

const londonAnchor = resolvePodiumAnchor(
  {
    origin: { lat: 51.50599, lon: -0.12599 },
    landmarks: [{ id: "big-ben", name: "Big Ben", position: [100.2, -560.5] }],
    spawnPoints: [[0, 0]],
  },
  () => 2.0,
);

describe("podiumFlight", () => {
  it("glides slowly past the left flank of the car at low height for the first second before accelerating down streets to the podium", () => {
    const dest = podiumWorldCameraPose(londonAnchor, podiumCameraFrame(1280, 720));
    const roadPath: Vec2[] = [
      [350, -120],
      [350, -340],
      [140, -340],
      [140, -540],
      [londonAnchor.x, londonAnchor.y],
    ];

    const startTarget: [number, number, number] = [350, 3.35, 132];
    const flight = createPodiumStreetFlight({
      start: { position: [350, 4.65, 112.4], target: startTarget, fov: 64 },
      car: { x: 350, y: -120, z: 2.0, heading: -Math.PI / 2, speed: 32 },
      dest,
      anchor: londonAnchor,
      roadPath,
      groundAt: () => 2.0,
      reducedMotion: false,
    });

    expect(flight.duration).toBeGreaterThan(2.5);
    expect(flight.duration).toBeLessThan(5.2);
    expect(flight.cruiseSpeed).toBeGreaterThanOrEqual(200);

    // Zero initial camera target snap toward Westminster at t = 0
    const atZero = flight.sample(0);
    expect(atZero.target[0]).toBeCloseTo(startTarget[0], 1);
    expect(atZero.target[1]).toBeCloseTo(startTarget[1], 1);
    expect(atZero.target[2]).toBeCloseTo(startTarget[2], 1);

    // Slow, non-immediate launch during the first second so the car is clearly seen getting passed
    const startSample = flight.sample(0.05);
    expect(startSample.arrived).toBe(false);
    expect(startSample.speedMps).toBeGreaterThanOrEqual(36);
    expect(startSample.speedMps).toBeLessThan(42);
    expect(startSample.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);

    const midPass = flight.sample(0.5);
    expect(midPass.speedMps).toBeGreaterThan(startSample.speedMps);
    expect(midPass.speedMps).toBeLessThan(48);
    expect(midPass.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);

    const endFirstSecond = flight.sample(0.95);
    expect(endFirstSecond.speedMps).toBeLessThan(50);
    expect(endFirstSecond.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);

    // Passes low on the LEFT side of the car (heading = -pi/2 => left vector is +X, car at x = 350)
    const passSamples = Array.from({ length: 12 }, (_, i) => flight.sample(0.45 + i * 0.05));
    const maxLeftOffset = Math.max(...passSamples.map((s) => s.position[0] - 350));
    const maxHeightDuringPass = Math.max(...passSamples.map((s) => s.position[1] - 2.0));
    expect(maxLeftOffset).toBeGreaterThan(2.5);
    expect(maxLeftOffset).toBeLessThan(4.5);
    expect(maxHeightDuringPass).toBeLessThan(2.2);

    // After the 1 s car pass, drone accelerates to >= 200 m/s street cruise with smooth flight FX
    const mid = flight.sample(flight.duration * 0.55);
    expect(mid.speedMps).toBeGreaterThanOrEqual(195);
    expect(mid.position[1]).toBeLessThan(15);
    expect(mid.fov).toBeGreaterThan(dest.fov + 5);
    expect(mid.fx.blur).toBeGreaterThan(0.8);
    expect(mid.fx.grade).toBeGreaterThan(0.8);
    expect(mid.fx.speedLines).toBeGreaterThanOrEqual(0.9);
    expect(mid.fx.boost).toBe(true);

    // Smooth power-curve deceleration glides gently into the podium instead of an abrupt jump
    const decelEarly = flight.sample(flight.duration * 0.85);
    const decelLate = flight.sample(flight.duration * 0.95);
    expect(decelEarly.speedMps).toBeGreaterThan(decelLate.speedMps);
    expect(decelLate.speedMps).toBeGreaterThan(0);
    expect(decelLate.speedMps).toBeLessThan(20);

    // Arrival zeroes all flight FX, bank, speed, and lands on dest pose
    const end = flight.sample(flight.duration);
    expect(end.arrived).toBe(true);
    expect(end.position).toEqual(dest.position);
    expect(end.target).toEqual(dest.target);
    expect(end.fov).toBe(dest.fov);
    expect(end.bank).toBe(0);
    expect(end.speedMps).toBe(0);
    expect(end.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);
  });

  it("ramps above 200 m/s on long cross-city routes while keeping the initial first-second pass slow", () => {
    const dest = podiumWorldCameraPose(londonAnchor, podiumCameraFrame(1280, 720));
    const roadPath: Vec2[] = [
      [1000, 600],
      [400, 600],
      [400, -550],
      [londonAnchor.x, londonAnchor.y],
    ];
    const flight = createPodiumStreetFlight({
      start: { position: [1008, 4.5, -600], target: [1000, 3, -600], fov: 62 },
      car: { x: 1000, y: 600, z: 2.0, heading: Math.PI, speed: 35 },
      dest,
      anchor: londonAnchor,
      roadPath,
      groundAt: () => 2.0,
      reducedMotion: false,
    });

    expect(flight.cruiseSpeed).toBeGreaterThan(250);
    expect(flight.duration).toBeLessThanOrEqual(5.4);
    expect(flight.sample(0.25).speedMps).toBeLessThan(48);
    expect(flight.sample(0.85).speedMps).toBeLessThan(55);
  });

  it("falls back cleanly without a roadPath and returns zero duration under reducedMotion", () => {
    const dest = podiumWorldCameraPose(londonAnchor, podiumCameraFrame(1280, 720));
    const fallback = createPodiumStreetFlight({
      start: { position: [220, 6, -150], target: [220, 3, -170], fov: 58 },
      car: { x: 220, y: 150, z: 2.0, heading: 0, speed: 20 },
      dest,
      anchor: londonAnchor,
      roadPath: null,
      groundAt: () => 2.0,
      reducedMotion: false,
    });
    expect(fallback.duration).toBeGreaterThan(1.0);
    expect(fallback.sample(fallback.duration).arrived).toBe(true);

    const reduced = createPodiumStreetFlight({
      start: { position: [220, 6, -150], target: [220, 3, -170], fov: 58 },
      car: { x: 220, y: 150, z: 2.0, heading: 0, speed: 20 },
      dest,
      anchor: londonAnchor,
      roadPath: null,
      groundAt: () => 2.0,
      reducedMotion: true,
    });
    expect(reduced.duration).toBe(0);
    const sample = reduced.sample(0);
    expect(sample.arrived).toBe(true);
    expect(sample.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);
  });
});
