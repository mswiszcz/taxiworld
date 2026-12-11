import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import {
  ELIZABETH_TOWER_AT,
  PODIUM_AUDIENCE_TOTAL,
  PODIUM_SLOTS,
  PODIUM_SPECTATOR_SLOTS,
  WESTMINSTER_CAMERA_POS,
  WESTMINSTER_PODIUM_POS,
  WESTMINSTER_SIGHTLINE_POS,
  clearOfPodiumDriftPaths,
  inPodiumKeepout,
  podiumCameraFrame,
  podiumCameraShot,
  podiumCarDriftPose,
  podiumCrowdSlots,
  podiumDisplayOrder,
  podiumFacingYaw,
  podiumFlightCamera,
  podiumFlightDuration,
  podiumKeepouts,
  resolvePodiumAnchor,
} from "./podiumLayout.ts";

describe("podiumLayout", () => {
  it("orders 1, 2, or 3 winners into visual #2 · #1 · #3 podium slots", () => {
    expect(podiumDisplayOrder([])).toEqual([]);
    expect(podiumDisplayOrder(["first"])).toEqual([{ entry: "first", rank: 1 }]);
    expect(podiumDisplayOrder(["first", "second"])).toEqual([
      { entry: "second", rank: 2 },
      { entry: "first", rank: 1 },
    ]);
    expect(podiumDisplayOrder(["first", "second", "third"])).toEqual([
      { entry: "second", rank: 2 },
      { entry: "first", rank: 1 },
      { entry: "third", rank: 3 },
    ]);
  });

  it("places stepped #1/#2/#3 player plinths in front, driverless cars behind, and staggers #1 -> #2 -> #3 drift", () => {
    const [first, second, third] = PODIUM_SLOTS;
    expect(first.rank).toBe(1);
    expect(first.x).toBe(0);
    expect(first.height).toBeGreaterThan(second.height);
    expect(second.height).toBeGreaterThan(third.height);
    expect(second.x).toBeLessThan(0);
    expect(third.x).toBeGreaterThan(0);

    for (const slot of PODIUM_SLOTS) {
      expect(slot.carZ).toBeLessThan(slot.z);
    }

    expect(first.driftDelay).toBeLessThan(second.driftDelay);
    expect(second.driftDelay).toBeLessThan(third.driftDelay);
    expect(first.idleClip).toBe("dance_twist");
  });

  it("drives staggered car drift poses and settles onto final behind-player spots", () => {
    const [first, second] = PODIUM_SLOTS;

    const beforeFirst = podiumCarDriftPose(first, first.driftDelay - 0.02, false);
    expect(beforeFirst.visible).toBe(false);
    expect(beforeFirst.settled).toBe(false);

    const midFirst = podiumCarDriftPose(first, first.driftDelay + 0.45, false);
    const earlySecond = podiumCarDriftPose(second, second.driftDelay - 0.02, false);
    expect(midFirst.visible).toBe(true);
    expect(midFirst.drifting).toBe(true);
    expect(midFirst.forward).toBeGreaterThan(1);
    expect(Math.abs(midFirst.steer)).toBeGreaterThan(0.01);
    expect(earlySecond.visible).toBe(false);

    const settled = podiumCarDriftPose(first, first.driftDelay + first.driftDuration + 0.1, false);
    expect(settled.settled).toBe(true);
    expect(settled.drifting).toBe(false);
    expect(settled.x).toBe(first.carX);
    expect(settled.z).toBe(first.carZ);
    expect(settled.yaw).toBe(first.carYaw);

    const reduced = podiumCarDriftPose(second, 0, true);
    expect(reduced.settled).toBe(true);
    expect(reduced.visible).toBe(true);
    expect(reduced.x).toBe(second.carX);
    expect(reduced.z).toBe(second.carZ);
  });

  it("anchors Westminster podium aiming local -Z toward Big Ben and falls back for non-London maps", () => {
    const londonAnchor = resolvePodiumAnchor(
      {
        origin: { lat: 51.50599, lon: -0.12599 },
        landmarks: [{ id: "big-ben", name: "Big Ben", position: [100.2, -560.5] }],
        spawnPoints: [[0, 0]],
      },
      () => 2.3,
    );
    expect([londonAnchor.x, londonAnchor.y]).toEqual(WESTMINSTER_PODIUM_POS);
    expect(londonAnchor.z).toBe(2.3);

    // Local -Z = (0, 0, -1) rotated by rotationY around Y gives (-sin(rotY), 0, -cos(rotY))
    const backVector = new Vector3(0, 0, -1).applyAxisAngle(
      new Vector3(0, 1, 0),
      londonAnchor.rotationY,
    );
    const toLandmark = new Vector3(
      londonAnchor.landmark[0] - londonAnchor.x,
      0,
      -(londonAnchor.landmark[1] - londonAnchor.y),
    ).normalize();
    expect(backVector.dot(toLandmark)).toBeGreaterThan(0.999);
    expect(ELIZABETH_TOWER_AT.lat).toBeCloseTo(51.50073);

    const keepouts = podiumKeepouts({
      landmarks: [{ id: "big-ben", name: "Big Ben", position: [100, -560] }],
    });
    expect(keepouts).toHaveLength(3);
    expect(
      inPodiumKeepout(WESTMINSTER_PODIUM_POS[0], WESTMINSTER_PODIUM_POS[1], 0.5, keepouts),
    ).toBe(true);
    expect(
      inPodiumKeepout(WESTMINSTER_CAMERA_POS[0], WESTMINSTER_CAMERA_POS[1], 0.5, keepouts),
    ).toBe(true);
    expect(
      inPodiumKeepout(WESTMINSTER_SIGHTLINE_POS[0], WESTMINSTER_SIGHTLINE_POS[1], 0.5, keepouts),
    ).toBe(true);
    // Mid-corridor ad post / phone box between camera and podium must be excluded
    expect(inPodiumKeepout(-5.4, -596.7, 1.0, keepouts)).toBe(true);
    expect(inPodiumKeepout(200, 200, 1.0, keepouts)).toBe(false);
    expect(podiumKeepouts({ landmarks: [{ id: "yard", name: "Yard", position: [0, 0] }] })).toEqual(
      [],
    );

    const fallback = resolvePodiumAnchor(
      {
        origin: { lat: 0, lon: 0 },
        landmarks: [{ id: "yard", name: "Yard", position: [30, 0] }],
        spawnPoints: [[0, 0]],
      },
      () => 0,
    );
    expect([fallback.x, fallback.y]).toEqual([0, 0]);
    expect(fallback.landmark).toEqual([30, 0]);

    const customCity = {
      origin: { lat: 0, lon: 0 },
      landmarks: [{ id: "big-ben", name: "Big Ben", position: [100, -560] as [number, number] }],
      spawnPoints: [[0, 0] as [number, number]],
      podium: { position: [50, 75] as [number, number], heading: Math.PI / 2 },
    };
    const customAnchor = resolvePodiumAnchor(customCity, () => 4.5);
    expect([customAnchor.x, customAnchor.y, customAnchor.z]).toEqual([50, 75, 4.5]);
    const customKeepouts = podiumKeepouts(customCity);
    expect(customKeepouts).toHaveLength(3);
    expect(inPodiumKeepout(50, 75, 0.5, customKeepouts)).toBe(true);
  });

  it("computes responsive podium camera framing for desktop, mobile landscape, and portrait", () => {
    const desktop = podiumCameraFrame(1280, 720);
    const landscape = podiumCameraFrame(844, 390);
    const portrait = podiumCameraFrame(390, 844);

    expect(desktop.fov).toBe(56);
    expect(landscape.fov).toBe(58);
    expect(landscape.position[2]).toBeGreaterThan(desktop.position[2]);
    expect(portrait.fov).toBe(58);
    expect(portrait.position[2]).toBeGreaterThan(landscape.position[2]);
  });

  it("sweeps a wide crane intro that settles smoothly into podiumCameraFrame", () => {
    const base = podiumCameraFrame(1280, 720);
    const opening = podiumCameraShot(1280, 720, 0, false);
    const settled = podiumCameraShot(1280, 720, 1.6, false);
    const reduced = podiumCameraShot(1280, 720, 0, true);

    expect(opening.fov).toBeGreaterThan(base.fov);
    expect(opening.position[1]).toBeGreaterThan(base.position[1]);
    expect(opening.position[2]).toBeGreaterThan(base.position[2]);
    expect(Math.abs(settled.position[2] - base.position[2])).toBeLessThan(1e-3);
    expect(settled.fov).toBe(base.fov);
    expect(reduced).toEqual(base);
    expect(podiumCameraShot(1280, 720, 0, false, true)).toEqual(base);
  });

  it("computes clamped rooftop-clearing aerial camera flight duration and trajectory", () => {
    expect(podiumFlightDuration(300, true)).toBe(0);
    expect(podiumFlightDuration(5, false)).toBe(0);
    expect(podiumFlightDuration(20, false)).toBeCloseTo(1.15);
    expect(podiumFlightDuration(1000, false)).toBeCloseTo(1.85);

    const start = {
      position: [180, 4, -220] as [number, number, number],
      target: [180, 2, -200] as [number, number, number],
      fov: 52,
    };
    const destPos = [-36, 4.3, 545] as const;
    const destTarget = [-34, 5.5, 557] as const;

    const atStart = podiumFlightCamera(start, destPos, destTarget, 56, 0);
    expect(atStart.position).toEqual(start.position);
    expect(atStart.target).toEqual(start.target);
    expect(atStart.fov).toBe(52);

    const atMid = podiumFlightCamera(start, destPos, destTarget, 56, 0.5);
    expect(atMid.position[1]).toBeGreaterThan(20);
    expect(atMid.fov).toBeGreaterThan(60);

    const atEnd = podiumFlightCamera(start, destPos, destTarget, 56, 1);
    expect(atEnd.position[0]).toBeCloseTo(destPos[0]);
    expect(atEnd.position[1]).toBeCloseTo(destPos[1]);
    expect(atEnd.position[2]).toBeCloseTo(destPos[2]);
    expect(atEnd.target[0]).toBeCloseTo(destTarget[0]);
    expect(atEnd.target[1]).toBeCloseTo(destTarget[1]);
    expect(atEnd.target[2]).toBeCloseTo(destTarget[2]);
    expect(atEnd.fov).toBeCloseTo(56);
  });

  it("places balanced clapping VIP spectators and street crowd around and behind cars, clear of deck, towers, and drift paths", () => {
    expect(PODIUM_SPECTATOR_SLOTS).toHaveLength(6);
    expect(PODIUM_SPECTATOR_SLOTS.filter((s) => s.x < 0)).toHaveLength(3);
    expect(PODIUM_SPECTATOR_SLOTS.filter((s) => s.x > 0)).toHaveLength(3);
    expect(podiumFacingYaw(-4.55, 2.85)).toBeCloseTo(Math.atan2(1.95, 4.55));
    expect(clearOfPodiumDriftPaths(0, -4.4)).toBe(false);
    expect(clearOfPodiumDriftPaths(10.3, -9.5)).toBe(false);

    for (const occupied of [0, 2, 4, 6]) {
      const crowd = podiumCrowdSlots(occupied);
      expect(occupied + crowd.length).toBe(PODIUM_AUDIENCE_TOTAL);

      const backStreet = crowd.filter((s) => s.z <= -7.2);
      expect(backStreet.length).toBeGreaterThanOrEqual(20);
      expect(backStreet.some((s) => s.x < -3)).toBe(true);
      expect(backStreet.some((s) => Math.abs(s.x) <= 3)).toBe(true);
      expect(backStreet.some((s) => s.x > 3)).toBe(true);

      const all = [
        ...PODIUM_SPECTATOR_SLOTS.slice(0, occupied).map((s) => ({
          x: s.x,
          z: s.z,
          yaw: s.yaw,
          clip: s.clip as string,
        })),
        ...crowd.map((s) => ({ x: s.x, z: s.z, yaw: s.yaw, clip: s.clip as string })),
      ];

      const clapping = all.filter((s) => s.clip === "cheer_b").length;
      const cheering = all.filter((s) => s.clip === "cheer_b" || s.clip === "cheer_a").length;
      expect(clapping / all.length).toBeGreaterThanOrEqual(0.6);
      expect(cheering / all.length).toBeGreaterThanOrEqual(0.9);

      for (let i = 0; i < all.length; i++) {
        const a = all[i]!;
        expect(clearOfPodiumDriftPaths(a.x, a.z, 2.8)).toBe(true);
        if (a.z > -7.2) {
          expect(Math.abs(a.x)).toBeGreaterThanOrEqual(4.4);
        }
        expect(Math.hypot(a.x + 6.55, a.z + 0.35)).toBeGreaterThanOrEqual(1.25);
        expect(Math.hypot(a.x - 6.55, a.z + 0.35)).toBeGreaterThanOrEqual(1.25);

        const targetZ = a.z <= -7.2 ? -0.5 : 0.9;
        const dx = 0 - a.x;
        const dz = targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        const dot = Math.cos(a.yaw) * dx + -Math.sin(a.yaw) * dz;
        expect(dot).toBeGreaterThan(0.7 * dist);

        for (let j = i + 1; j < all.length; j++) {
          const b = all[j]!;
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(0.85);
        }
      }
    }
  });
});
