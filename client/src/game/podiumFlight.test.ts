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
  it("starts right next to the car with gentle drone acceleration and cruises streets to the podium", () => {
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

    expect(flight.duration).toBeGreaterThan(2.0);
    expect(flight.duration).toBeLessThan(4.5);
    expect(flight.cruiseSpeed).toBeGreaterThanOrEqual(200);

    // Gentle non-instant drone launch: stays right near car speed at t = 0.05 s and t = 0.25 s
    const startSample = flight.sample(0.05);
    expect(startSample.arrived).toBe(false);
    expect(startSample.speedMps).toBeGreaterThanOrEqual(31);
    expect(startSample.speedMps).toBeLessThan(40);
    expect(startSample.fx).toEqual(ZERO_PODIUM_FLIGHT_FX);

    const besideCar = flight.sample(0.25);
    expect(besideCar.speedMps).toBeGreaterThan(startSample.speedMps);
    expect(besideCar.speedMps).toBeLessThan(65);
    // Passes right alongside the car laterally (heading = -pi/2 => car centerline is x = 350)
    const minLateralPass = Math.min(
      ...Array.from({ length: 16 }, (_, i) => {
        const p = flight.sample(0.1 + i * 0.04).position;
        return Math.hypot(p[0] - 350, p[2] - 120);
      }),
    );
    expect(minLateralPass).toBeGreaterThan(1.5);
    expect(minLateralPass).toBeLessThan(7);

    // Mid-flight street cruise hits >= 200 m/s at drone street height (< 15 m) with smooth flight FX
    const mid = flight.sample(flight.duration * 0.45);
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

  it("ramps above 200 m/s on long cross-city routes while keeping the initial drone takeoff gentle", () => {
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
    expect(flight.duration).toBeLessThanOrEqual(4.5);
    expect(flight.sample(0.25).speedMps).toBeLessThan(75);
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
