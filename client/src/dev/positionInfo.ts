import {
  CITIES,
  type CarId,
  type CityData,
  type CityId,
  type Landmark,
  type Road,
} from "@taxiworld/shared";
import { Vector3, type PerspectiveCamera } from "three";
import { cameraSearch, type ProfileName } from "./cameraParams.ts";

const EARTH_RADIUS = 6_371_008.8;
const DEG = Math.PI / 180;
const MPS_TO_MPH = 2.23693629;

export interface DevCabPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speedMps: number;
  car: CarId;
}

export interface CameraPoseInfo {
  x: number;
  y: number;
  z: number;
  ground: number;
  h: number;
  yaw: number;
  pitch: number;
  fov: number;
  three: [number, number, number];
}

export interface CabPoseInfo {
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  headingRad: number;
  speedMps: number;
  speedMph: number;
  car: CarId;
}

export interface LandmarkRef {
  id: string;
  name: string;
  distanceM: number;
}

export interface RoadRef {
  name: string;
  kind: Road["kind"];
  bridge: boolean;
  distanceM: number;
}

export interface PositionReport {
  kind: "level" | "garage";
  city?: string;
  profile: ProfileName;
  wireframe: boolean;
  camera: CameraPoseInfo;
  cab?: CabPoseInfo;
  latLon?: { lat: number; lon: number };
  nearestLandmark?: LandmarkRef;
  nearestRoad?: RoadRef;
  cameraUrl?: string;
  cabCameraUrl?: string;
  captureView?: string;
}

export interface PositionReportInput {
  kind: "level" | "garage";
  camera: PerspectiveCamera;
  profile: ProfileName;
  wireframe: boolean;
  city?: CityData;
  surfaceHeight?: (x: number, y: number) => number;
  cab?: DevCabPose;
  originUrl?: string;
}

const directionScratch = new Vector3();

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100 || 0;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000 || 0;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000 || 0;
}

function fmt1(value: number): string {
  return String(round1(value));
}

/** Wraps degrees to [-180, 180) matching cameraParams.ts. */
export function wrapDegrees(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180;
}

/** Converts a Three.js PerspectiveCamera pose into Taxiworld world metres and degrees. */
export function extractCameraPose(
  camera: PerspectiveCamera,
  surfaceHeight?: (x: number, y: number) => number,
): CameraPoseInfo {
  const tx = camera.position.x;
  const ty = camera.position.y;
  const tz = camera.position.z;
  const x = tx;
  const y = -tz;
  const z = ty;
  const ground = surfaceHeight ? surfaceHeight(x, y) : 0;
  const h = clamp(z - ground, 0.5, 600);
  camera.getWorldDirection(directionScratch);
  const pitch = clamp(Math.asin(clamp(directionScratch.y, -1, 1)) / DEG, -89, 89);
  const yaw = wrapDegrees(Math.atan2(-directionScratch.z, directionScratch.x) / DEG);
  const fov = clamp(camera.fov, 15, 120);
  return {
    x: round2(x),
    y: round2(y),
    z: round2(z),
    ground: round2(ground),
    h: round2(h),
    yaw: round2(yaw),
    pitch: round2(pitch),
    fov: round1(fov),
    three: [round2(tx), round2(ty), round2(tz)],
  };
}

/** Inverse equirectangular local projection matching tools/mapgen/geometry.ts. */
export function unprojectLatLon(
  origin: { lat: number; lon: number },
  x: number,
  y: number,
): { lat: number; lon: number } {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return {
    lat: round6(origin.lat + y / metresPerDegLat),
    lon: round6(origin.lon + x / metresPerDegLon),
  };
}

export function findNearestLandmark(
  landmarks: readonly Landmark[],
  x: number,
  y: number,
): LandmarkRef | undefined {
  let best: LandmarkRef | undefined;
  let bestDist = Infinity;
  for (const landmark of landmarks) {
    const distance = Math.hypot(landmark.position[0] - x, landmark.position[1] - y);
    if (distance < bestDist) {
      bestDist = distance;
      best = { id: landmark.id, name: landmark.name, distanceM: round1(distance) };
    }
  }
  return best;
}

function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function findNearestRoad(roads: readonly Road[], x: number, y: number): RoadRef | undefined {
  let best: RoadRef | undefined;
  let bestDist = Infinity;
  for (const road of roads) {
    const points = road.points;
    if (points.length === 0) continue;
    let dist = Infinity;
    if (points.length === 1) {
      dist = Math.hypot(points[0]![0] - x, points[0]![1] - y);
    } else {
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i]!;
        const b = points[i + 1]!;
        dist = Math.min(dist, pointToSegmentDistance(x, y, a[0], a[1], b[0], b[1]));
      }
    }
    if (dist < bestDist) {
      bestDist = dist;
      best = {
        name: road.name ?? road.kind,
        kind: road.kind,
        bridge: road.bridge,
        distanceM: round1(dist),
      };
    }
  }
  return best;
}

function isCameraCity(cityId: string): cityId is CityId {
  return (CITIES as readonly string[]).includes(cityId);
}

/** Builds a complete coordinate and scene-context report for agents and dev UI. */
export function buildPositionReport(input: PositionReportInput): PositionReport {
  const camera = extractCameraPose(input.camera, input.surfaceHeight);
  const cab: CabPoseInfo | undefined = input.cab
    ? {
        x: round2(input.cab.x),
        y: round2(input.cab.y),
        z: round2(input.cab.z),
        headingDeg: round2(wrapDegrees(input.cab.heading / DEG)),
        headingRad: round4(input.cab.heading),
        speedMps: round2(input.cab.speedMps),
        speedMph: round1(input.cab.speedMps * MPS_TO_MPH),
        car: input.cab.car,
      }
    : undefined;

  const refX = cab ? cab.x : camera.x;
  const refY = cab ? cab.y : camera.y;
  const city = input.city;
  const latLon = city ? unprojectLatLon(city.origin, refX, refY) : undefined;
  const nearestLandmark = city ? findNearestLandmark(city.landmarks, refX, refY) : undefined;
  const nearestRoad = city ? findNearestRoad(city.roads, refX, refY) : undefined;
  const captureView =
    input.kind === "level"
      ? `spot:${[camera.x, camera.y, camera.h, camera.yaw, camera.pitch, camera.fov].map(round1).join("/")}`
      : undefined;

  let cameraUrl: string | undefined;
  let cabCameraUrl: string | undefined;
  if (city && isCameraCity(city.id)) {
    const base = input.originUrl ?? "";
    const cameraQuery = cameraSearch({
      city: city.id,
      profile: input.profile,
      x: camera.x,
      y: camera.y,
      h: camera.h,
      yaw: camera.yaw,
      pitch: camera.pitch,
      fov: camera.fov,
    });
    cameraUrl = `${base}/dev/city-editor.html?${cameraQuery}`;
    if (cab) {
      const cabQuery = cameraSearch({
        city: city.id,
        profile: input.profile,
        x: camera.x,
        y: camera.y,
        h: camera.h,
        yaw: camera.yaw,
        pitch: camera.pitch,
        fov: camera.fov,
        cab: { x: cab.x, y: cab.y, heading: cab.headingDeg },
      });
      cabCameraUrl = `${base}/dev/city-editor.html?${cabQuery}`;
    }
  }

  return {
    kind: input.kind,
    ...(city ? { city: city.id } : {}),
    profile: input.profile,
    wireframe: input.wireframe,
    camera,
    ...(cab ? { cab } : {}),
    ...(latLon ? { latLon } : {}),
    ...(nearestLandmark ? { nearestLandmark } : {}),
    ...(nearestRoad ? { nearestRoad } : {}),
    ...(cameraUrl ? { cameraUrl } : {}),
    ...(cabCameraUrl ? { cabCameraUrl } : {}),
    ...(captureView ? { captureView } : {}),
  };
}

/** Formats a multi-line agent-friendly text block for clipboard copy. */
export function formatPositionText(report: PositionReport): string {
  const { camera } = report;
  const sceneLabel = report.city ? `${report.city} (${report.kind})` : report.kind;
  const lines = [
    `Scene: ${sceneLabel} | Profile: ${report.profile} | Wireframe: ${report.wireframe ? "ON" : "OFF"}`,
    `Camera: x=${camera.x} y=${camera.y} z=${camera.z} h=${camera.h} (ground=${camera.ground}) | yaw=${camera.yaw}deg pitch=${camera.pitch}deg fov=${camera.fov} | three=[${camera.three.join(", ")}]`,
  ];
  if (report.cab) {
    const c = report.cab;
    lines.push(
      `Cab: x=${c.x} y=${c.y} z=${c.z} | heading=${c.headingDeg}deg (${c.headingRad}rad) | car=${c.car} | speed=${c.speedMph}mph (${c.speedMps}m/s)`,
    );
  }
  const contextParts: string[] = [];
  if (report.nearestLandmark) {
    contextParts.push(
      `landmark="${report.nearestLandmark.name}" (${report.nearestLandmark.id}, ${report.nearestLandmark.distanceM}m)`,
    );
  }
  if (report.nearestRoad) {
    const bridgeTag = report.nearestRoad.bridge ? ", bridge" : "";
    contextParts.push(
      `road="${report.nearestRoad.name}" (${report.nearestRoad.kind}${bridgeTag}, ${report.nearestRoad.distanceM}m)`,
    );
  }
  if (report.latLon) {
    contextParts.push(`lat=${report.latLon.lat}, lon=${report.latLon.lon}`);
  }
  if (contextParts.length > 0) lines.push(`Context: ${contextParts.join(" | ")}`);
  if (report.cameraUrl) lines.push(`Camera URL: ${report.cameraUrl}`);
  if (report.cabCameraUrl) lines.push(`Cab URL: ${report.cabCameraUrl}`);
  if (report.captureView) lines.push(`Capture --views: ${report.captureView}`);
  return lines.join("\n");
}

/** Compact 2-3 line overlay text for burning onto PNG screenshots. */
export function formatOverlayLines(report: PositionReport): string[] {
  const { camera } = report;
  const sceneTag = (report.city ?? report.kind).toUpperCase();
  const wireTag = report.wireframe ? " [WIREFRAME]" : "";
  const line1 = `${sceneTag}/${report.profile}${wireTag}  CAM x=${fmt1(camera.x)} y=${fmt1(camera.y)} z=${fmt1(camera.z)} (h=${fmt1(camera.h)})  yaw=${fmt1(camera.yaw)}deg pitch=${fmt1(camera.pitch)}deg fov=${fmt1(camera.fov)}`;

  const parts2: string[] = [];
  if (report.cab) {
    parts2.push(
      `CAB x=${fmt1(report.cab.x)} y=${fmt1(report.cab.y)} z=${fmt1(report.cab.z)} hdg=${fmt1(report.cab.headingDeg)}deg ${report.cab.car}`,
    );
  }
  if (report.nearestLandmark) {
    parts2.push(`NEAR ${report.nearestLandmark.id} (${fmt1(report.nearestLandmark.distanceM)}m)`);
  }
  if (report.nearestRoad) {
    parts2.push(`ROAD ${report.nearestRoad.name} (${fmt1(report.nearestRoad.distanceM)}m)`);
  }
  if (report.latLon) {
    parts2.push(`GPS ${report.latLon.lat},${report.latLon.lon}`);
  }

  const lines = [line1];
  if (parts2.length > 0) lines.push(parts2.join("  |  "));

  const parts3: string[] = [];
  if (report.captureView) parts3.push(`VIEW ${report.captureView}`);
  if (report.cameraUrl) {
    const queryIndex = report.cameraUrl.indexOf("/dev/city-editor.html");
    parts3.push(queryIndex >= 0 ? report.cameraUrl.slice(queryIndex) : report.cameraUrl);
  }
  if (parts3.length > 0) lines.push(parts3.join("  |  "));
  return lines;
}

/** Builds a descriptive, filesystem-safe filename from camera coordinates. */
export function screenshotFilename(report: PositionReport): string {
  const label = (report.city ?? report.kind).replace(/[^a-zA-Z0-9_-]+/g, "-");
  const { x, y, yaw } = report.camera;
  return `taxiworld-${label}_x${Math.round(x)}_y${Math.round(y)}_yaw${Math.round(yaw)}.png`;
}
