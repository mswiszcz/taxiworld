import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CollisionWorld, type CityData } from "@taxiworld/shared";
import {
  MAX_SPEED_CAMERAS,
  SPEED_CAMERA_COOLDOWN_S,
  SPEED_CAMERA_GLOBAL_COOLDOWN_S,
  SPEED_CAMERA_PARAPET_OFFSET,
  SPEED_CAMERA_THRESHOLD_MPH,
  SPEED_CAMERA_WALL_HEIGHT,
  SpeedCameraTracker,
  planSpeedCameras,
  type SpeedCameraCity,
  type SpeedCameraSite,
  type SpeedCameraWorld,
} from "./speedCameras.ts";

function flatWorld(insideBuildings: [number, number, number, number][] = []): SpeedCameraWorld {
  return {
    groundHeight: () => 0,
    insideBuilding: (x, y) =>
      insideBuildings.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1),
  };
}

function makeCity(overrides: Partial<SpeedCameraCity> = {}): SpeedCameraCity {
  return {
    roads: [],
    buildings: [],
    landmarks: [],
    props: [],
    ...overrides,
  };
}

describe("planSpeedCameras", () => {
  it("mounts wall cameras flush on roadside building walls at 5 m height facing the road", () => {
    const city = makeCity({
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          name: "Whitehall",
          points: [
            [-50, 0],
            [50, 0],
          ],
        },
      ],
      buildings: [
        {
          base: 0,
          height: 14,
          footprint: [
            [-20, 8],
            [20, 8],
            [20, 20],
            [-20, 20],
          ],
        },
      ],
    });
    const world = flatWorld([[-20, 8, 20, 20]]);

    const sites = planSpeedCameras(city, world);
    expect(sites).toHaveLength(1);
    const site = sites[0]!;
    expect(site.mount).toBe("wall");
    expect(site.anchor).toEqual([0, 8]);
    expect(site.roadPoint).toEqual([0, 0]);
    expect(site.mountHeight).toBe(SPEED_CAMERA_WALL_HEIGHT);
    expect(site.mountHeading).toBeCloseTo(-Math.PI / 2, 5);
    expect(site.label).toBe("WHITEHALL");
  });

  it("mounts bridge parapet cameras strictly outboard of bridge parapets facing inward", () => {
    const city = makeCity({
      roads: [
        {
          kind: "major",
          width: 12,
          bridge: true,
          name: "Westminster Bridge",
          points: [
            [0, 0],
            [120, 0],
          ],
        },
      ],
    });

    const sites = planSpeedCameras(city, {
      groundHeight: () => 6,
      insideBuilding: () => false,
    });
    expect(sites).toHaveLength(1);
    const site = sites[0]!;
    expect(site.mount).toBe("parapet");
    expect(site.groundZ).toBe(6);
    expect(site.mountHeight).toBe(0);
    // Anchor sits outboard of the half-width (6 m) + parapet offset (0.65 m).
    const lateral = Math.hypot(
      site.anchor[0] - site.roadPoint[0],
      site.anchor[1] - site.roadPoint[1],
    );
    expect(lateral).toBeCloseTo(6 + SPEED_CAMERA_PARAPET_OFFSET, 4);
    // mountHeading points back toward roadPoint.
    const toRoadX = site.roadPoint[0] - site.anchor[0];
    const toRoadY = site.roadPoint[1] - site.anchor[1];
    expect(
      Math.cos(site.mountHeading) * toRoadX + Math.sin(site.mountHeading) * toRoadY,
    ).toBeGreaterThan(0.99);
  });

  it("enforces ramp keepout and Westminster podium keepout", () => {
    const city = makeCity({
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          name: "Ramp Road",
          points: [
            [-50, 0],
            [50, 0],
          ],
        },
        {
          kind: "major",
          width: 10,
          bridge: false,
          name: "Parliament Square",
          points: [
            [-50, -598],
            [50, -598],
          ],
        },
      ],
      buildings: [
        {
          base: 0,
          height: 14,
          footprint: [
            [-20, 8],
            [20, 8],
            [20, 20],
            [-20, 20],
          ],
        },
        {
          base: 0,
          height: 14,
          footprint: [
            [-20, -590],
            [20, -590],
            [20, -578],
            [-20, -578],
          ],
        },
      ],
      landmarks: [{ id: "big-ben", name: "Big Ben", position: [100, -560] }],
      props: [
        {
          kind: "ramp",
          position: [2, 0],
          heading: 0,
          length: 10,
          width: 5,
          height: 2,
        },
      ],
    });

    const sites = planSpeedCameras(city, flatWorld());
    expect(sites).toEqual([]);
  });

  it("returns no cameras on service-road-only maps like school.json", () => {
    const schoolRaw = readFileSync(resolve(process.cwd(), "shared/data/school.json"), "utf8");
    const school = JSON.parse(schoolRaw) as CityData;
    const world = new CollisionWorld(school);
    expect(planSpeedCameras(school, world)).toEqual([]);
  });

  it("places a curated set of wall and parapet cameras across London without blocking roads", () => {
    const londonRaw = readFileSync(resolve(process.cwd(), "shared/data/london.json"), "utf8");
    const london = JSON.parse(londonRaw) as CityData;
    const world = new CollisionWorld(london);
    const sites = planSpeedCameras(london, world);

    expect(sites.length).toBeGreaterThanOrEqual(4);
    expect(sites.length).toBeLessThanOrEqual(MAX_SPEED_CAMERAS);
    expect(sites.some((site) => site.mount === "wall")).toBe(true);
    expect(sites.some((site) => site.mount === "parapet")).toBe(true);

    for (const site of sites) {
      if (site.mount === "wall") {
        expect(site.mountHeight).toBeGreaterThanOrEqual(SPEED_CAMERA_WALL_HEIGHT);
      } else {
        const dist = Math.hypot(
          site.anchor[0] - site.roadPoint[0],
          site.anchor[1] - site.roadPoint[1],
        );
        expect(dist).toBeGreaterThan(site.roadHalfWidth + 0.5);
      }
    }
  });
});

describe("SpeedCameraTracker", () => {
  const siteA: SpeedCameraSite = {
    id: 0,
    mount: "wall",
    anchor: [0, 8],
    roadPoint: [0, 0],
    mountHeading: -Math.PI / 2,
    roadHeading: 0,
    roadHalfWidth: 5,
    groundZ: 0,
    mountHeight: 5,
    label: "WHITEHALL",
  };
  const siteB: SpeedCameraSite = {
    ...siteA,
    id: 1,
    anchor: [250, 8],
    roadPoint: [250, 0],
    label: "THE MALL",
  };

  it("ignores passes below threshold speed and triggers at or above threshold", () => {
    const tracker = new SpeedCameraTracker([siteA]);
    expect(tracker.update(-10, 0, 0, 60, 1)).toBeUndefined();
    expect(tracker.update(2, 0, 0, SPEED_CAMERA_THRESHOLD_MPH - 1, 1.1)).toBeUndefined();

    tracker.reset();
    expect(tracker.update(-6, 0, 0, 82, 2)).toBeUndefined();
    const flash = tracker.update(6, 0, 0, 82, 2.2);
    expect(flash).toEqual({ site: siteA, mph: 82, label: "WHITEHALL" });
  });

  it("enforces per-camera cooldown, global cooldown, and height separation", () => {
    const tracker = new SpeedCameraTracker([siteA, siteB]);
    tracker.update(-5, 0, 0, 90, 1);
    expect(tracker.update(5, 0, 0, 90, 1.1)?.site.id).toBe(0);

    // Another camera cannot fire within SPEED_CAMERA_GLOBAL_COOLDOWN_S
    tracker.update(245, 0, 0, 90, 1.1 + SPEED_CAMERA_GLOBAL_COOLDOWN_S - 0.5);
    expect(
      tracker.update(255, 0, 0, 90, 1.1 + SPEED_CAMERA_GLOBAL_COOLDOWN_S - 0.4),
    ).toBeUndefined();

    // Same camera cannot re-fire within SPEED_CAMERA_COOLDOWN_S
    tracker.update(-5, 0, 0, 90, 1.1 + SPEED_CAMERA_COOLDOWN_S - 1);
    expect(tracker.update(5, 0, 0, 90, 1.1 + SPEED_CAMERA_COOLDOWN_S - 0.9)).toBeUndefined();

    // Driving under a bridge (height mismatch > 4.5 m) does not trigger
    tracker.update(245, 0, 6.5, 90, 18);
    expect(tracker.update(255, 0, 6.5, 90, 18.1)).toBeUndefined();

    // Move off the corridor cleanly, then pass siteB at deck height after cooldowns
    tracker.update(245, 30, 0, 40, 19);
    tracker.update(245, 0, 0, 96, 20);
    expect(tracker.update(255, 0, 0, 96, 20.1)).toEqual({
      site: siteB,
      mph: 96,
      label: "THE MALL",
    });
  });
});
