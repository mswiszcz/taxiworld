import { encodeHeights, type CityData } from "@taxiworld/shared";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { parseViews } from "../../../tools/art/captureViews.ts";
import { cameraSearch, parseCameraParams } from "./cameraParams.ts";
import {
  buildPositionReport,
  extractCameraPose,
  findNearestLandmark,
  findNearestRoad,
  formatOverlayLines,
  formatPositionText,
  screenshotFilename,
  unprojectLatLon,
} from "./positionInfo.ts";

const DEG = Math.PI / 180;

function makeCity(id: string): CityData {
  return {
    id,
    name: "Test City",
    attribution: "test",
    origin: { lat: 51.5, lon: -0.12 },
    bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
    roads: [
      {
        kind: "major",
        width: 8,
        bridge: false,
        name: "Whitehall",
        points: [
          [0, 0],
          [100, 0],
        ],
      },
      {
        kind: "minor",
        width: 5,
        bridge: true,
        name: "River Crossing",
        points: [
          [200, -100],
          [200, 100],
        ],
      },
    ],
    buildings: [],
    areas: [],
    landmarks: [
      { id: "big-ben", name: "Big Ben", position: [10, 20] },
      { id: "london-eye", name: "London Eye", position: [300, -100] },
    ],
    spawnPoints: [[0, 0]],
    terrain: {
      cellSize: 1000,
      cols: 2,
      rows: 2,
      minX: -500,
      minY: -500,
      waterLevel: 0,
      heights: encodeHeights([0, 0, 0, 0]),
    },
    props: [],
    perimeter: [],
    adSlots: [],
  };
}

function cameraAt(
  x: number,
  y: number,
  ground: number,
  h: number,
  yawDeg: number,
  pitchDeg: number,
  fov = 65,
): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, 16 / 9, 1, 1000);
  camera.position.set(x, ground + h, -y);
  const yaw = yawDeg * DEG;
  const pitch = pitchDeg * DEG;
  const dir = new Vector3(
    Math.cos(pitch) * Math.cos(yaw),
    Math.sin(pitch),
    -Math.cos(pitch) * Math.sin(yaw),
  );
  camera.lookAt(camera.position.clone().add(dir));
  camera.updateMatrixWorld();
  return camera;
}

describe("extractCameraPose", () => {
  it("round-trips world coordinates, yaw quadrants, pitch, height, and fov with cameraParams", () => {
    const cases = [
      { x: 0, y: 0, ground: 2, h: 40, yaw: 0, pitch: -20, fov: 65 },
      { x: -67, y: -421, ground: 3, h: 12.5, yaw: -151, pitch: -6, fov: 49 },
      { x: 40, y: 250, ground: 0, h: 25, yaw: 90, pitch: 15, fov: 55 },
      { x: -120, y: 80, ground: 5, h: 8, yaw: -90, pitch: -45, fov: 72 },
      { x: 244, y: -573, ground: 6.2, h: 2.4, yaw: 179.5, pitch: 7, fov: 55 },
    ];

    for (const c of cases) {
      const cam = cameraAt(c.x, c.y, c.ground, c.h, c.yaw, c.pitch, c.fov);
      const pose = extractCameraPose(cam, () => c.ground);
      expect(pose.x).toBeCloseTo(c.x, 1);
      expect(pose.y).toBeCloseTo(c.y, 1);
      expect(pose.h).toBeCloseTo(c.h, 1);
      expect(pose.yaw).toBeCloseTo(c.yaw, 1);
      expect(pose.pitch).toBeCloseTo(c.pitch, 1);
      expect(pose.fov).toBeCloseTo(c.fov, 1);

      const roundTripped = parseCameraParams(
        cameraSearch({
          city: "london",
          profile: "desktop",
          x: pose.x,
          y: pose.y,
          h: pose.h,
          yaw: pose.yaw,
          pitch: pose.pitch,
          fov: pose.fov,
        }),
      );
      expect(roundTripped.x).toBeCloseTo(c.x, 1);
      expect(roundTripped.y).toBeCloseTo(c.y, 1);
      expect(roundTripped.h).toBeCloseTo(c.h, 1);
      expect(roundTripped.yaw).toBeCloseTo(c.yaw, 1);
      expect(roundTripped.pitch).toBeCloseTo(c.pitch, 1);
    }
  });
});

describe("unprojectLatLon and spatial lookups", () => {
  it("returns origin at (0, 0) and shifts lat/lon consistently with east/north metres", () => {
    const origin = { lat: 51.5, lon: -0.12 };
    expect(unprojectLatLon(origin, 0, 0)).toEqual(origin);
    const moved = unprojectLatLon(origin, 1000, 1000);
    expect(moved.lat).toBeGreaterThan(origin.lat);
    expect(moved.lon).toBeGreaterThan(origin.lon);
  });

  it("finds nearest landmark and nearest road segment with bridge flag", () => {
    const city = makeCity("london");
    expect(findNearestLandmark(city.landmarks, 13, 24)).toEqual({
      id: "big-ben",
      name: "Big Ben",
      distanceM: 5,
    });
    expect(findNearestRoad(city.roads, 50, 3)).toEqual({
      name: "Whitehall",
      kind: "major",
      bridge: false,
      distanceM: 3,
    });
    expect(findNearestRoad(city.roads, 198, 25)).toEqual({
      name: "River Crossing",
      kind: "minor",
      bridge: true,
      distanceM: 2,
    });
  });
});

describe("buildPositionReport and formatters", () => {
  it("produces valid captureViews and camera URLs for known cities and omits URLs for school", () => {
    const london = makeCity("london");
    const cam = cameraAt(40, -493, 1.5, 12, -122, -8, 51);
    const report = buildPositionReport({
      kind: "level",
      camera: cam,
      profile: "desktop",
      wireframe: true,
      city: london,
      surfaceHeight: () => 1.5,
      cab: { x: 42, y: -490, z: 1.5, heading: Math.PI / 2, speedMps: 10, car: "cabbie" },
      originUrl: "http://localhost:5173",
    });

    expect(report.cameraUrl).toContain("http://localhost:5173/dev/city-editor.html?");
    expect(report.cameraUrl).toContain("city=london");
    expect(report.cabCameraUrl).toContain("cab=42%2C-490%2C90");
    expect(report.captureView).toMatch(/^spot:/);
    const parsedViews = parseViews(report.captureView!);
    expect(parsedViews).toHaveLength(1);
    expect(parsedViews[0]!.x).toBeCloseTo(40, 1);

    const text = formatPositionText(report);
    expect(text).toContain("Camera:");
    expect(text).toContain("Cab:");
    expect(text).toContain("Capture --views: spot:");

    const overlay = formatOverlayLines(report);
    expect(overlay.length).toBe(3);
    expect(overlay[0]).toContain("[WIREFRAME]");
    expect(screenshotFilename(report)).toBe("taxiworld-london_x40_y-493_yaw-122.png");

    const schoolReport = buildPositionReport({
      kind: "level",
      camera: cam,
      profile: "phone",
      wireframe: false,
      city: makeCity("school"),
    });
    expect(schoolReport.cameraUrl).toBeUndefined();
    expect(schoolReport.cabCameraUrl).toBeUndefined();
    expect(schoolReport.captureView).toMatch(/^spot:/);
  });
});
