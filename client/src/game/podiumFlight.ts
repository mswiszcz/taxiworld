import type { Vec2 } from "@taxiworld/shared";
import type { PodiumAnchor, PodiumCameraFrame } from "./podiumLayout.ts";

export interface PodiumFlightCarPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
}

export interface PodiumFlightFx {
  blur: number;
  grade: number;
  speedLines: number;
  boost: boolean;
}

export const ZERO_PODIUM_FLIGHT_FX: PodiumFlightFx = {
  blur: 0,
  grade: 0,
  speedLines: 0,
  boost: false,
};

export interface PodiumFlightSample {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  bank: number;
  speedMps: number;
  distanceToDest: number;
  progress: number;
  arrived: boolean;
  fx: PodiumFlightFx;
}

export interface PodiumStreetFlight {
  readonly duration: number;
  readonly totalLength: number;
  readonly cruiseSpeed: number;
  sample(elapsed: number, destOverride?: PodiumCameraFrame): PodiumFlightSample;
}

export interface PodiumStreetFlightOptions {
  start: PodiumCameraFrame;
  car: PodiumFlightCarPose;
  dest: PodiumCameraFrame;
  anchor: PodiumAnchor;
  roadPath: readonly Vec2[] | null;
  groundAt: (x: number, y: number) => number;
  reducedMotion: boolean;
  brakeHoldSeconds?: number;
}

type Point3 = readonly [number, number, number];

const BASE_CRUISE_SPEED = 200;
const MAX_CRUISE_SPEED = 900;
const LONG_ROUTE_TARGET_CRUISE = 1.9;
const ACCEL_SECONDS = 1.45;
const DECEL_SECONDS = 1.4;
const DECEL_POWER = 2.4;
const CAR_PASS_AHEAD = 2.0;
const CAR_PASS_SIDE = 3.2;
const CAR_PASS_HEIGHT = 2.1;
const STREET_HEIGHT = 6.5;
const CORNER_LIFT_MAX = 3.5;
const CORNER_FILLET_RADIUS = 12;
const DEST_APPROACH_FAR = 48;
const DEST_APPROACH_NEAR = 16;
const LOOKAHEAD_METRES = 38;
const MAX_BANK_RAD = 0.11;
const MAX_FOV_BOOST = 16;
const MAX_FOV = 78;
const LUT_STEPS = 128;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(a: Point3, b: Point3, t: number): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function dist3(a: Point3, b: Point3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function distXZ(a: Point3, b: Point3): number {
  return Math.hypot(b[0] - a[0], b[2] - a[2]);
}

/** Transforms a local podium camera frame into Three.js world space matching `PodiumStage`. */
export function podiumWorldCameraPose(
  anchor: PodiumAnchor,
  localFrame: PodiumCameraFrame,
): PodiumCameraFrame {
  const cos = Math.cos(anchor.rotationY);
  const sin = Math.sin(anchor.rotationY);
  const toWorld = ([lx, ly, lz]: Point3): [number, number, number] => [
    lx * cos + lz * sin + anchor.x,
    ly + anchor.z,
    -lx * sin + lz * cos - anchor.y,
  ];
  return {
    fov: localFrame.fov,
    position: toWorld(localFrame.position),
    target: toWorld(localFrame.target),
  };
}

function catmullPoint(p0: Point3, p1: Point3, p2: Point3, p3: Point3, t: number): Point3 {
  const d01 = Math.max(1e-3, Math.sqrt(dist3(p0, p1)));
  const d12 = Math.max(1e-3, Math.sqrt(dist3(p1, p2)));
  const d23 = Math.max(1e-3, Math.sqrt(dist3(p2, p3)));

  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const u = lerp(t1, t2, t);

  const mix = (a: Point3, b: Point3, ta: number, tb: number): Point3 => {
    const w = (u - ta) / (tb - ta);
    return lerp3(a, b, w);
  };

  const a1 = mix(p0, p1, t0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

interface SplineSample {
  pos: Point3;
  dist: number;
}

function buildStreetWaypoints(options: PodiumStreetFlightOptions): Point3[] {
  const { start, car, dest, anchor, roadPath, groundAt } = options;
  const fwdX = Math.cos(car.heading);
  const fwdZ = -Math.sin(car.heading);
  // Car right vector in Three.js scene space (fwd × +Y)
  const rightX = Math.sin(car.heading);
  const rightZ = Math.cos(car.heading);
  const carSceneXZ: Point3 = [car.x, car.z, -car.y];
  const destPos: Point3 = dest.position;
  const leadAhead = 18 + clamp(car.speed * 0.35, 0, 14);

  // Pick the lateral pass side toward the podium/road so the drone glides right past the cab smoothly
  const sideRef =
    roadPath && roadPath.length >= 2
      ? ([
          roadPath[Math.min(2, roadPath.length - 1)]![0],
          -roadPath[Math.min(2, roadPath.length - 1)]![1],
        ] as const)
      : ([destPos[0], destPos[2]] as const);
  const sideDot = (sideRef[0] - carSceneXZ[0]) * rightX + (sideRef[1] - carSceneXZ[2]) * rightZ;
  const sideSign = sideDot < -1 ? -1 : 1;

  const carPass: Point3 = [
    car.x + fwdX * CAR_PASS_AHEAD + rightX * sideSign * CAR_PASS_SIDE,
    car.z + CAR_PASS_HEIGHT,
    -car.y + fwdZ * CAR_PASS_AHEAD + rightZ * sideSign * CAR_PASS_SIDE,
  ];
  const carLead: Point3 = [
    car.x + fwdX * leadAhead + rightX * sideSign * 1.1,
    car.z + 4.4,
    -car.y + fwdZ * leadAhead + rightZ * sideSign * 1.1,
  ];

  const totalXZ = distXZ(carPass, destPos);

  const streetRaw: [number, number][] = [];
  if (roadPath && roadPath.length >= 2) {
    for (const [wx, wy] of roadPath) {
      const sz = -wy;
      const fromCar = Math.hypot(wx - carSceneXZ[0], sz - carSceneXZ[2]);
      const fromDest = Math.hypot(wx - destPos[0], sz - destPos[2]);
      if (fromCar < leadAhead + 12 || fromDest < 42) continue;
      // Skip points that sit behind the car's forward overtake corridor
      const aheadDot = (wx - carLead[0]) * fwdX + (sz - carLead[2]) * fwdZ;
      if (fromCar < leadAhead + 35 && aheadDot < 0) continue;
      if (streetRaw.length > 0) {
        const prev = streetRaw[streetRaw.length - 1]!;
        if (Math.hypot(wx - prev[0], sz - prev[1]) < 6) continue;
      }
      streetRaw.push([wx, sz]);
    }
  }

  const streetPoints: Point3[] = [];
  if (streetRaw.length >= 2) {
    const pushStreet = (sx: number, sz: number, lift = 0) => {
      const ground = groundAt(sx, -sz);
      streetPoints.push([sx, ground + STREET_HEIGHT + lift, sz]);
    };
    pushStreet(streetRaw[0]![0], streetRaw[0]![1]);
    for (let i = 1; i < streetRaw.length - 1; i++) {
      const prev = streetRaw[i - 1]!;
      const curr = streetRaw[i]!;
      const next = streetRaw[i + 1]!;
      const ax = curr[0] - prev[0];
      const az = curr[1] - prev[1];
      const bx = next[0] - curr[0];
      const bz = next[1] - curr[1];
      const lenA = Math.hypot(ax, az);
      const lenB = Math.hypot(bx, bz);
      if (lenA < 1e-3 || lenB < 1e-3) continue;
      const dot = clamp((ax * bx + az * bz) / (lenA * lenB), -1, 1);
      const turnAngle = Math.acos(dot);
      if (turnAngle > 0.18) {
        const radius = Math.min(CORNER_FILLET_RADIUS, lenA * 0.35, lenB * 0.35);
        const cornerLift = Math.min(CORNER_LIFT_MAX, turnAngle * 2.2);
        pushStreet(curr[0] - (ax / lenA) * radius, curr[1] - (az / lenA) * radius, cornerLift);
        pushStreet(curr[0] + (bx / lenB) * radius, curr[1] + (bz / lenB) * radius, cornerLift);
      } else {
        pushStreet(curr[0], curr[1]);
      }
    }
    const last = streetRaw[streetRaw.length - 1]!;
    pushStreet(last[0], last[1]);
  } else if (streetRaw.length === 1) {
    const [sx, sz] = streetRaw[0]!;
    streetPoints.push([sx, groundAt(sx, -sz) + STREET_HEIGHT, sz]);
  }

  const waypoints: Point3[] = [start.position];
  if (totalXZ > 24) {
    waypoints.push(carPass, carLead);
  } else if (totalXZ > 10) {
    waypoints.push(carPass);
  }

  if (streetPoints.length > 0) {
    waypoints.push(...streetPoints);
  } else if (totalXZ > 45) {
    const anchorFrom = waypoints[waypoints.length - 1]!;
    const midX = lerp(anchorFrom[0], destPos[0], 0.5);
    const midZ = lerp(anchorFrom[2], destPos[2], 0.5);
    const apex = clamp(totalXZ * 0.14, 12, 58);
    waypoints.push([midX, Math.max(anchorFrom[1], destPos[1]) + apex, midZ]);
  }

  const frontX = Math.sin(anchor.rotationY);
  const frontZ = Math.cos(anchor.rotationY);
  if (totalXZ > 70) {
    waypoints.push([
      destPos[0] + frontX * DEST_APPROACH_FAR,
      destPos[1] + 2.6,
      destPos[2] + frontZ * DEST_APPROACH_FAR,
    ]);
  }
  if (totalXZ > 30) {
    waypoints.push([
      destPos[0] + frontX * DEST_APPROACH_NEAR,
      destPos[1] + 0.7,
      destPos[2] + frontZ * DEST_APPROACH_NEAR,
    ]);
  }

  waypoints.push(destPos);

  const deduped: Point3[] = [waypoints[0]!];
  for (let i = 1; i < waypoints.length; i++) {
    const pt = waypoints[i]!;
    if (dist3(deduped[deduped.length - 1]!, pt) >= 1.5 || i === waypoints.length - 1) {
      deduped.push(pt);
    }
  }
  return deduped;
}

function sampleSpline(waypoints: readonly Point3[]): SplineSample[] {
  if (waypoints.length < 2) {
    return [{ pos: waypoints[0] ?? [0, 0, 0], dist: 0 }];
  }
  const n = waypoints.length;
  const ghostStart: Point3 = [
    2 * waypoints[0]![0] - waypoints[1]![0],
    2 * waypoints[0]![1] - waypoints[1]![1],
    2 * waypoints[0]![2] - waypoints[1]![2],
  ];
  const ghostEnd: Point3 = [
    2 * waypoints[n - 1]![0] - waypoints[n - 2]![0],
    2 * waypoints[n - 1]![1] - waypoints[n - 2]![1],
    2 * waypoints[n - 1]![2] - waypoints[n - 2]![2],
  ];
  const pts: Point3[] = [ghostStart, ...waypoints, ghostEnd];
  const out: SplineSample[] = [{ pos: waypoints[0]!, dist: 0 }];
  let total = 0;

  for (let seg = 0; seg < n - 1; seg++) {
    const p0 = pts[seg]!;
    const p1 = pts[seg + 1]!;
    const p2 = pts[seg + 2]!;
    const p3 = pts[seg + 3]!;
    const chord = dist3(p1, p2);
    const steps = clamp(Math.ceil(chord / 7), 6, 24);
    for (let s = 1; s <= steps; s++) {
      const pos = catmullPoint(p0, p1, p2, p3, s / steps);
      total += dist3(out[out.length - 1]!.pos, pos);
      out.push({ pos, dist: total });
    }
  }
  return out;
}

function sampleAtDistance(samples: readonly SplineSample[], dist: number): Point3 {
  if (samples.length === 0) return [0, 0, 0];
  const maxDist = samples[samples.length - 1]!.dist;
  if (dist <= 0) return samples[0]!.pos;
  if (dist >= maxDist) return samples[samples.length - 1]!.pos;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.dist <= dist) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const span = b.dist - a.dist;
  const t = span > 1e-6 ? (dist - a.dist) / span : 0;
  return lerp3(a.pos, b.pos, t);
}

/** Gentle drone ease-in: zero initial velocity jump and zero initial acceleration (C² at 0, C¹ at 1, integral = 0.4). */
function droneAccelEase(u: number): number {
  const t = clamp(u, 0, 1);
  return t * t * t * (4 - 3 * t);
}

interface VelocityLut {
  duration: number;
  cruiseSpeed: number;
  startSpeed: number;
  times: Float64Array;
  dists: Float64Array;
  speeds: Float64Array;
}

function buildVelocityLut(totalLength: number, carSpeed: number): VelocityLut {
  const v0 = clamp(Math.max(carSpeed, 10), 10, 55);
  const targetCruise = clamp(
    totalLength / LONG_ROUTE_TARGET_CRUISE,
    BASE_CRUISE_SPEED,
    MAX_CRUISE_SPEED,
  );
  // Integral of lerp(v0, targetCruise, droneAccelEase(u)) over [0, 1] is v0 + 0.4 * (targetCruise - v0)
  const accelDistEstimate = (v0 + 0.4 * (targetCruise - v0)) * ACCEL_SECONDS;
  const decelDistEstimate = (targetCruise * DECEL_SECONDS) / (DECEL_POWER + 1);
  const minFullRoute = accelDistEstimate + decelDistEstimate;

  let accel = ACCEL_SECONDS;
  let decel = DECEL_SECONDS;
  let cruiseSpeed = targetCruise;
  let cruiseTime = 0;

  if (totalLength >= minFullRoute) {
    cruiseTime = (totalLength - minFullRoute) / cruiseSpeed;
  } else {
    const scale = totalLength / Math.max(1, minFullRoute);
    accel = Math.max(0.55, ACCEL_SECONDS * Math.sqrt(scale));
    decel = Math.max(0.7, DECEL_SECONDS * Math.sqrt(scale));
    const denom = 0.4 * accel + decel / (DECEL_POWER + 1);
    const rawPeak = (totalLength - 0.6 * v0 * accel) / Math.max(0.2, denom);
    cruiseSpeed = clamp(rawPeak, Math.max(v0 * 1.15, 28), BASE_CRUISE_SPEED);
  }

  const duration = accel + cruiseTime + decel;
  const rawSpeedAt = (t: number): number => {
    if (t <= accel) {
      return lerp(v0, cruiseSpeed, droneAccelEase(t / accel));
    }
    if (t <= accel + cruiseTime) {
      return cruiseSpeed;
    }
    const u = clamp((t - accel - cruiseTime) / decel, 0, 1);
    return cruiseSpeed * Math.pow(1 - u, DECEL_POWER);
  };

  const times = new Float64Array(LUT_STEPS + 1);
  const dists = new Float64Array(LUT_STEPS + 1);
  const speeds = new Float64Array(LUT_STEPS + 1);
  for (let i = 0; i <= LUT_STEPS; i++) {
    const t = (i / LUT_STEPS) * duration;
    times[i] = t;
    speeds[i] = rawSpeedAt(t);
    if (i > 0) {
      const dt = times[i]! - times[i - 1]!;
      dists[i] = dists[i - 1]! + 0.5 * (speeds[i - 1]! + speeds[i]!) * dt;
    }
  }
  const integrated = dists[LUT_STEPS]!;
  const norm = integrated > 1e-4 ? totalLength / integrated : 1;
  for (let i = 0; i <= LUT_STEPS; i++) {
    dists[i] = dists[i]! * norm;
    speeds[i] = speeds[i]! * norm;
  }

  return { duration, cruiseSpeed: cruiseSpeed * norm, startSpeed: v0 * norm, times, dists, speeds };
}

/**
 * Builds a street-following nitro camera flyover from the player's car to Westminster podium.
 */
export function createPodiumStreetFlight(options: PodiumStreetFlightOptions): PodiumStreetFlight {
  const { start, car, dest, reducedMotion } = options;
  if (reducedMotion) {
    return {
      duration: 0,
      totalLength: 0,
      cruiseSpeed: 0,
      sample: (_elapsed, destOverride = dest) => ({
        position: [...destOverride.position],
        target: [...destOverride.target],
        fov: destOverride.fov,
        bank: 0,
        speedMps: 0,
        distanceToDest: 0,
        progress: 1,
        arrived: true,
        fx: ZERO_PODIUM_FLIGHT_FX,
      }),
    };
  }

  const waypoints = buildStreetWaypoints(options);
  const samples = sampleSpline(waypoints);
  const totalLength = samples[samples.length - 1]?.dist ?? 0;
  if (totalLength < 6) {
    return {
      duration: 0,
      totalLength,
      cruiseSpeed: 0,
      sample: (_elapsed, destOverride = dest) => ({
        position: [...destOverride.position],
        target: [...destOverride.target],
        fov: destOverride.fov,
        bank: 0,
        speedMps: 0,
        distanceToDest: 0,
        progress: 1,
        arrived: true,
        fx: ZERO_PODIUM_FLIGHT_FX,
      }),
    };
  }

  const lut = buildVelocityLut(totalLength, car.speed);

  const sampleMotion = (elapsed: number): { dist: number; speedMps: number } => {
    const t = clamp(elapsed, 0, lut.duration);
    const exact = (t / lut.duration) * LUT_STEPS;
    const i0 = Math.min(LUT_STEPS - 1, Math.floor(exact));
    const frac = exact - i0;
    return {
      dist: lerp(lut.dists[i0]!, lut.dists[i0 + 1]!, frac),
      speedMps: lerp(lut.speeds[i0]!, lut.speeds[i0 + 1]!, frac),
    };
  };

  return {
    duration: lut.duration,
    totalLength,
    cruiseSpeed: lut.cruiseSpeed,
    sample(elapsed: number, destOverride: PodiumCameraFrame = dest): PodiumFlightSample {
      if (elapsed >= lut.duration) {
        return {
          position: [...destOverride.position],
          target: [...destOverride.target],
          fov: destOverride.fov,
          bank: 0,
          speedMps: 0,
          distanceToDest: 0,
          progress: 1,
          arrived: true,
          fx: ZERO_PODIUM_FLIGHT_FX,
        };
      }

      const progress = clamp(elapsed / lut.duration, 0, 1);
      const { dist, speedMps } = sampleMotion(elapsed);
      const distanceToDest = Math.max(0, totalLength - dist);
      const rawPos = sampleAtDistance(samples, dist);
      // Blend final 8% seamlessly onto destOverride in case viewport resized mid-flight
      const endAlign = smoothstep(0.92, 1.0, progress);
      const position = lerp3(rawPos, destOverride.position, endAlign);

      const aheadDist = Math.min(totalLength, dist + LOOKAHEAD_METRES);
      const roadAim = sampleAtDistance(samples, aheadDist);
      const startWeight = 1 - smoothstep(0.12, 0.8, elapsed);
      const destWeight = smoothstep(75, 14, distanceToDest);
      const roadWeight = Math.max(0, 1 - startWeight - destWeight);
      const sumW = startWeight + roadWeight + destWeight || 1;
      const target: [number, number, number] = [
        (start.target[0] * startWeight +
          roadAim[0] * roadWeight +
          destOverride.target[0] * destWeight) /
          sumW,
        (start.target[1] * startWeight +
          roadAim[1] * roadWeight +
          destOverride.target[1] * destWeight) /
          sumW,
        (start.target[2] * startWeight +
          roadAim[2] * roadWeight +
          destOverride.target[2] * destWeight) /
          sumW,
      ];

      // Subtle roll bank proportional to horizontal curvature, zeroed during start & landing
      const back = sampleAtDistance(samples, Math.max(0, dist - 8));
      const fwd = sampleAtDistance(samples, Math.min(totalLength, dist + 8));
      const v1x = rawPos[0] - back[0];
      const v1z = rawPos[2] - back[2];
      const v2x = fwd[0] - rawPos[0];
      const v2z = fwd[2] - rawPos[2];
      const len1 = Math.hypot(v1x, v1z);
      const len2 = Math.hypot(v2x, v2z);
      let bank = 0;
      if (len1 > 1e-3 && len2 > 1e-3) {
        const crossY = (v1x * v2z - v1z * v2x) / (len1 * len2);
        const bankMask = smoothstep(0.08, 0.28, progress) * (1 - smoothstep(0.76, 0.95, progress));
        bank =
          clamp(crossY * (speedMps / BASE_CRUISE_SPEED) * 0.24, -MAX_BANK_RAD, MAX_BANK_RAD) *
          bankMask;
      }

      const fadeStart = Math.max(0, lut.duration - 1.15);
      const fadeEnd = Math.max(fadeStart + 0.05, lut.duration - 0.15);
      const arrivalFade = 1 - smoothstep(fadeStart, fadeEnd, elapsed);
      const fxLow = Math.max(55, lut.startSpeed * 1.3);
      const fxHigh = Math.max(195, lut.startSpeed * 3.2);
      const speedNorm = smoothstep(fxLow, fxHigh, speedMps) * arrivalFade;
      const baseFov = lerp(start.fov, destOverride.fov, progress);
      const fov = Math.min(MAX_FOV, baseFov + speedNorm * MAX_FOV_BOOST);

      const fx: PodiumFlightFx =
        speedNorm > 1e-4
          ? {
              blur: speedNorm * 1.05,
              grade: speedNorm * 0.95,
              speedLines: Math.min(1, speedNorm * 1.05),
              boost: speedNorm > 0.18,
            }
          : ZERO_PODIUM_FLIGHT_FX;

      return {
        position,
        target,
        fov,
        bank,
        speedMps,
        distanceToDest,
        progress,
        arrived: false,
        fx,
      };
    },
  };
}
