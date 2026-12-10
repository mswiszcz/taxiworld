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
  it("ramps smoothly past the car and cruises streets at 200 m/s with exaggerated nitro FX", () => {
    const dest = podiumWorldCameraPose(londonAnchor, podiumCameraFrame(1280, 720));
    const roadPath: Vec2[] = [
      [350, -120],
      [350, -340],
      [140, -340],
      [140, -540],
      [londonAnchor.x, londonAnchor.y],
    ];

    const flight = createPodiumStreetFlight({
      start: { position: [342, 4.5, 120], target: [350, 3, 120], fov: 64 },
      car: { x: 350, y: -120, z: 2.0, heading: -Math.PI / 2, speed: 32 },
      dest,
      anchor: londonAnchor,
      roadPath,
      groundAt: () => 2.0,
      reducedMotion: false,
    });

    expect(flight.duration).toBeGreaterThan(1.5);
    expect(flight.duration).toBeLessThan(4.5);
    expect(flight.cruiseSpeed).toBeGreaterThanOrEqual(200);

    // Smooth non-instant start: at t = 0.05 s speed is >= car speed (never dips behind), not 200 m/s
    const startSample = flight.sample(0.05);
    expect(startSample.arrived).toBe(false);
    expect(startSample.speedMps).toBeGreaterThanOrEqual(32);
    expect(startSample.speedMps).toBeLessThan(65);

    // Mid-flight street cruise hits >= 200 m/s at street height (not 72 m rooftop arc) + exaggerated nitro FX
    const mid = flight.sample(flight.duration * 0.45);
    expect(mid.speedMps).toBeGreaterThanOrEqual(195);
    expect(mid.position[1]).toBeLessThan(15);
    expect(mid.fov).toBeGreaterThan(dest.fov + 5);
    expect(mid.fx.blur).toBeGreaterThan(1);
    expect(mid.fx.grade).toBeGreaterThan(1);
    expect(mid.fx.speedLines).toBe(1);
    expect(mid.fx.boost).toBe(true);

    // Smooth power-curve deceleration glides gently into the podium instead of an abrupt jump
    const decelEarly = flight.sample(flight.duration * 0.85);
    const decelLate = flight.sample(flight.duration * 0.95);
    expect(decelEarly.speedMps).toBeGreaterThan(decelLate.speedMps);
    expect(decelLate.speedMps).toBeGreaterThan(0);
    expect(decelLate.speedMps).toBeLessThan(20);

    // Arrival zeroes all nitro FX, bank, speed, and lands on dest pose
    const end = flight.sample(flight.duration);
    expect(end.arrived).toBe(true);
    expect(end.position).toEqual(dest.position);
    expect(end.target).toEqual(dest.target);
    expect(end.fov).toBe(dest.fov);
    expect(end.bank).toBe(0);
    expect(end.speedMps).toBe(0);
    expect(end.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);
  });

  it("ramps above 200 m/s on long cross-city routes to cap flight duration", () => {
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
    expect(flight.duration).toBeLessThanOrEqual(4.3);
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
