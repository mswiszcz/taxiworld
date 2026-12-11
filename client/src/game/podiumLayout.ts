import { projectLatLon, wrapAngle, type CityData, type Vec2 } from "@taxiworld/shared";

export const WESTMINSTER_PODIUM_POS: Vec2 = [2, -598];
export const WESTMINSTER_CAMERA_POS: Vec2 = [-10.5, -599.6];
export const WESTMINSTER_SIGHTLINE_POS: Vec2 = [24, -594.5];
export const ELIZABETH_TOWER_AT = { lat: 51.50073, lon: -0.12462 } as const;

export interface PodiumKeepout {
  position: Vec2;
  radius: number;
}

export interface PodiumAnchor {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  landmark: Vec2;
}

export interface PodiumSlot {
  rank: 1 | 2 | 3;
  x: number;
  z: number;
  height: number;
  playerYaw: number;
  idleClip: "cheer_a" | "cheer_b" | "dance_twist";
  carX: number;
  carZ: number;
  carYaw: number;
  driftDelay: number;
  driftDuration: number;
  driftStart: readonly [number, number];
  driftControl: readonly [number, number];
  driftSpinSign: 1 | -1;
  color: string;
  spotColor: string;
  medal: "1ST" | "2ND" | "3RD";
}

export interface PodiumCarDriftPose {
  x: number;
  z: number;
  yaw: number;
  forward: number;
  steer: number;
  braking: boolean;
  drifting: boolean;
  slip: number;
  settled: boolean;
  visible: boolean;
}

export interface PodiumCameraFrame {
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
}

export type PodiumCameraFlightStart = PodiumCameraFrame;

/**
 * Local podium frame: +Z faces the camera, -Z points toward Big Ben / Westminster landmark,
 * +X is camera right, +Y is up.
 * Players stand on stepped front plinths while their driverless cabs drift in behind them.
 */
export const PODIUM_SLOTS: readonly [PodiumSlot, PodiumSlot, PodiumSlot] = [
  {
    rank: 1,
    x: 0,
    z: 0.9,
    height: 1.05,
    playerYaw: -Math.PI / 2,
    idleClip: "dance_twist",
    carX: 0,
    carZ: -4.4,
    carYaw: -Math.PI / 2 + 0.42,
    driftDelay: 0.08,
    driftDuration: 1.05,
    driftStart: [15.0, -15.0],
    driftControl: [7.0, -4.2],
    driftSpinSign: -1,
    color: "#ffc21a",
    spotColor: "#ffe066",
    medal: "1ST",
  },
  {
    rank: 2,
    x: -2.4,
    z: 1.05,
    height: 0.65,
    playerYaw: -Math.PI / 2 + 0.14,
    idleClip: "cheer_b",
    carX: -5.2,
    carZ: -3.2,
    carYaw: -Math.PI / 2 + 0.64,
    driftDelay: 0.28,
    driftDuration: 1.05,
    driftStart: [-22.0, -11.5],
    driftControl: [-11.0, -2.5],
    driftSpinSign: 1,
    color: "#cbd5e1",
    spotColor: "#bae6fd",
    medal: "2ND",
  },
  {
    rank: 3,
    x: 2.4,
    z: 1.15,
    height: 0.38,
    playerYaw: -Math.PI / 2 - 0.14,
    idleClip: "cheer_a",
    carX: 5.2,
    carZ: -3.2,
    carYaw: -Math.PI / 2 - 0.64,
    driftDelay: 0.48,
    driftDuration: 1.05,
    driftStart: [22.0, -11.5],
    driftControl: [11.5, -2.5],
    driftSpinSign: -1,
    color: "#d97706",
    spotColor: "#fdba74",
    medal: "3RD",
  },
];

export interface PodiumSpectatorSlot {
  x: number;
  z: number;
  yaw: number;
  clip: "cheer_b" | "cheer_a";
  idleTime: number;
}

export interface PodiumCrowdSlot {
  x: number;
  z: number;
  yaw: number;
  variant: number;
  look: number;
  clip: "cheer_b" | "cheer_a" | "hail";
  phase: number;
  rate: number;
}

/** Returns true when `(x, z)` in local podium space stays at least `clearance` m from all car pads and Bezier drift paths. */
export function clearOfPodiumDriftPaths(x: number, z: number, clearance = 2.8): boolean {
  const steps = 24;
  for (const slot of PODIUM_SLOTS) {
    if (Math.hypot(x - slot.carX, z - slot.carZ) < clearance) return false;
    const [p0x, p0z] = slot.driftStart;
    const [p1x, p1z] = slot.driftControl;
    const p2x = slot.carX;
    const p2z = slot.carZ;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const inv = 1 - s;
      const px = inv * inv * p0x + 2 * inv * s * p1x + s * s * p2x;
      const pz = inv * inv * p0z + 2 * inv * s * p1z + s * s * p2z;
      if (Math.hypot(x - px, z - pz) < clearance) return false;
    }
  }
  return true;
}

/** Both PersonaFigure and Figures face +X at yaw = 0, so facing (targetX, targetZ) is atan2(-dz, dx). */
export function podiumFacingYaw(x: number, z: number, targetX = 0, targetZ = 0.9): number {
  return Math.atan2(-(targetZ - z), targetX - x);
}

const VIP_COORDS: readonly { x: number; z: number; clip: "cheer_b" | "cheer_a" }[] = [
  { x: -4.55, z: 2.85, clip: "cheer_b" },
  { x: 4.55, z: 2.85, clip: "cheer_b" },
  { x: -4.65, z: 4.15, clip: "cheer_b" },
  { x: 4.65, z: 4.15, clip: "cheer_a" },
  { x: -4.5, z: 5.45, clip: "cheer_b" },
  { x: 4.5, z: 5.45, clip: "cheer_b" },
];

/** Front-row spots flanking the velvet stanchions for non-top-3 match players. */
export const PODIUM_SPECTATOR_SLOTS: readonly PodiumSpectatorSlot[] = VIP_COORDS.map(
  ({ x, z, clip }, index) => ({
    x,
    z,
    yaw: podiumFacingYaw(x, z),
    clip,
    idleTime: index * 0.35,
  }),
);

function crowdUnit(seed: number): number {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

const STREET_CROWD_TEMPLATE: readonly { x: number; z: number; jitter: number }[] = [
  { x: 5.25, z: 1.35, jitter: 0.08 },
  { x: 5.45, z: 2.4, jitter: 0.08 },
  { x: 4.85, z: 6.55, jitter: 0.08 },
  { x: 5.25, z: 7.65, jitter: 0.08 },
  { x: 6.45, z: 1.75, jitter: 0.12 },
  { x: 6.45, z: 2.95, jitter: 0.12 },
  { x: 6.45, z: 4.15, jitter: 0.12 },
  { x: 6.45, z: 5.35, jitter: 0.12 },
  { x: 6.45, z: 6.6, jitter: 0.12 },
  { x: 6.45, z: 7.9, jitter: 0.12 },
  { x: 7.75, z: 2.05, jitter: 0.14 },
  { x: 7.75, z: 3.4, jitter: 0.14 },
  { x: 7.75, z: 4.75, jitter: 0.14 },
  { x: 7.75, z: 6.15, jitter: 0.14 },
  { x: 7.75, z: 7.55, jitter: 0.14 },
  { x: 9.25, z: 1.85, jitter: 0.14 },
  { x: 9.25, z: 3.45, jitter: 0.14 },
  { x: 9.25, z: 5.05, jitter: 0.14 },
  { x: 9.25, z: 6.65, jitter: 0.14 },
];

const BACK_STREET_TEMPLATE: readonly { x: number; z: number; jitter: number }[] = [
  // Center-back square behind Car #1
  { x: -2.85, z: -8.0, jitter: 0.16 },
  { x: -1.75, z: -8.35, jitter: 0.16 },
  { x: 0.15, z: -7.85, jitter: 0.16 },
  { x: 1.3, z: -8.15, jitter: 0.16 },
  { x: -1.65, z: -10.35, jitter: 0.18 },
  { x: -0.35, z: -10.9, jitter: 0.18 },
  { x: 0.85, z: -10.45, jitter: 0.18 },
  { x: 2.1, z: -11.65, jitter: 0.18 },
  { x: 3.25, z: -12.35, jitter: 0.18 },
  { x: -3.2, z: -13.25, jitter: 0.2 },
  { x: -1.95, z: -13.95, jitter: 0.2 },
  { x: -0.25, z: -15.1, jitter: 0.2 },
  { x: 1.05, z: -15.75, jitter: 0.2 },
  { x: -1.8, z: -17.1, jitter: 0.2 },
  { x: 2.3, z: -17.4, jitter: 0.2 },
  // Left-back street pockets behind Car #2
  { x: -4.85, z: -8.25, jitter: 0.16 },
  { x: -5.95, z: -8.85, jitter: 0.16 },
  { x: -7.55, z: -9.45, jitter: 0.18 },
  { x: -8.65, z: -10.25, jitter: 0.18 },
  { x: -10.65, z: -11.2, jitter: 0.18 },
  { x: -11.85, z: -11.95, jitter: 0.18 },
  { x: -5.85, z: -12.4, jitter: 0.18 },
  { x: -6.95, z: -13.15, jitter: 0.18 },
  { x: -9.2, z: -14.45, jitter: 0.2 },
  { x: -10.4, z: -15.15, jitter: 0.2 },
  { x: -13.0, z: -14.2, jitter: 0.2 },
  { x: -5.4, z: -15.8, jitter: 0.2 },
  // Right-back street pockets behind Car #1's diagonal entry
  { x: 5.15, z: -12.25, jitter: 0.18 },
  { x: 6.25, z: -13.05, jitter: 0.18 },
  { x: 7.65, z: -14.2, jitter: 0.18 },
  { x: 8.75, z: -15.05, jitter: 0.18 },
  { x: 4.95, z: -15.85, jitter: 0.18 },
  { x: 6.15, z: -16.65, jitter: 0.18 },
  { x: 9.85, z: -16.95, jitter: 0.2 },
  { x: 11.05, z: -17.65, jitter: 0.2 },
  { x: 12.55, z: -18.1, jitter: 0.2 },
];

const BACK_STREET_CLIPS: readonly PodiumCrowdSlot["clip"][] = [
  "cheer_b",
  "cheer_b",
  "cheer_a",
  "cheer_b",
  "cheer_a",
  "cheer_b",
  "cheer_b",
  "cheer_a",
  "hail",
  "cheer_b",
];

function buildBackStreetSpots(): readonly PodiumCrowdSlot[] {
  const placed: PodiumCrowdSlot[] = [];
  BACK_STREET_TEMPLATE.forEach((point, i) => {
    const idx = 300 + i;
    const jx = (crowdUnit(idx * 11 + 1) - 0.5) * 2 * point.jitter;
    const jz = (crowdUnit(idx * 11 + 2) - 0.5) * 2 * point.jitter;
    const x = point.x + jx;
    const z = point.z + jz;
    if (!clearOfPodiumDriftPaths(x, z, 2.8)) return;
    if (Math.hypot(x + 6.55, z + 0.35) < 1.5 || Math.hypot(x - 6.55, z + 0.35) < 1.5) return;
    if (placed.some((other) => Math.hypot(other.x - x, other.z - z) < 0.9)) return;
    placed.push({
      x,
      z,
      yaw: podiumFacingYaw(x, z, 0, -0.5) + (crowdUnit(idx * 19 + 5) - 0.5) * 0.44,
      variant: Math.floor(crowdUnit(idx * 17 + 3) * 65536),
      look: Math.floor(crowdUnit(idx * 29 + 7) * 1024),
      clip: BACK_STREET_CLIPS[i % BACK_STREET_CLIPS.length]!,
      phase: crowdUnit(idx * 43 + 11),
      rate: 0.88 + crowdUnit(idx * 53 + 13) * 0.24,
    });
  });
  return placed;
}

const BACK_STREET_SPOTS = buildBackStreetSpots();

/** Total combined Westminster audience (VIP players + wing crowd + scattered back-street crowd). */
export const PODIUM_AUDIENCE_TOTAL =
  PODIUM_SPECTATOR_SLOTS.length + STREET_CROWD_TEMPLATE.length * 2 + BACK_STREET_SPOTS.length;

/** Deterministic clapping/cheering street crowd flanking the podium and scattered behind the cars. */
export function podiumCrowdSlots(occupiedSpectators = 0): PodiumCrowdSlot[] {
  const taken = Math.max(
    0,
    Math.min(PODIUM_SPECTATOR_SLOTS.length, Math.floor(occupiedSpectators)),
  );
  const slots: PodiumCrowdSlot[] = [];

  for (let i = taken; i < PODIUM_SPECTATOR_SLOTS.length; i++) {
    const vip = PODIUM_SPECTATOR_SLOTS[i]!;
    slots.push({
      x: vip.x,
      z: vip.z,
      yaw: vip.yaw + (crowdUnit(i * 19 + 5) - 0.5) * 0.24,
      variant: Math.floor(crowdUnit(i * 17 + 3) * 65536),
      look: Math.floor(crowdUnit(i * 29 + 7) * 1024),
      clip: vip.clip,
      phase: crowdUnit(i * 43 + 11),
      rate: 0.88 + crowdUnit(i * 53 + 13) * 0.24,
    });
  }

  let seed = 100;
  for (const side of [-1, 1] as const) {
    for (const point of STREET_CROWD_TEMPLATE) {
      const idx = seed++;
      const jx = (crowdUnit(idx * 11 + 1) - 0.5) * 2 * point.jitter;
      const jz = (crowdUnit(idx * 11 + 2) - 0.5) * 2 * point.jitter;
      const x = side * point.x + jx;
      const z = point.z + jz;
      slots.push({
        x,
        z,
        yaw: podiumFacingYaw(x, z) + (crowdUnit(idx * 19 + 5) - 0.5) * 0.36,
        variant: Math.floor(crowdUnit(idx * 17 + 3) * 65536),
        look: Math.floor(crowdUnit(idx * 29 + 7) * 1024),
        clip: idx % 4 === 0 ? "cheer_a" : "cheer_b",
        phase: crowdUnit(idx * 43 + 11),
        rate: 0.88 + crowdUnit(idx * 53 + 13) * 0.24,
      });
    }
  }

  for (const spot of BACK_STREET_SPOTS) {
    slots.push(spot);
  }

  return slots;
}

const VISUAL_RANK_ORDER: readonly (1 | 2 | 3)[] = [2, 1, 3];

/** Maps rank-sorted top-3 entries ([1st, 2nd, 3rd]) into visual left-to-right order (#2, #1, #3). */
export function podiumDisplayOrder<T>(entries: readonly T[]): { entry: T; rank: 1 | 2 | 3 }[] {
  const ordered: { entry: T; rank: 1 | 2 | 3 }[] = [];
  for (const rank of VISUAL_RANK_ORDER) {
    const entry = entries[rank - 1];
    if (entry !== undefined) ordered.push({ entry, rank });
  }
  return ordered;
}

export function derivePodiumKeepouts(pos: Vec2, ux: number, uy: number): PodiumKeepout[] {
  return [
    { position: pos, radius: 17 },
    { position: [pos[0] - ux * 12.6, pos[1] - uy * 12.6], radius: 12 },
    { position: [pos[0] + ux * 22.2, pos[1] + uy * 22.2], radius: 11 },
  ];
}

function customPodiumBasis(
  city: Pick<CityData, "landmarks"> & Partial<Pick<CityData, "origin" | "podium">>,
): { pos: Vec2; ux: number; uy: number; landmark: Vec2 } | null {
  const custom = city.podium;
  if (!custom) return null;
  const pos = custom.position;
  if (custom.heading !== undefined) {
    const ux = Math.cos(custom.heading);
    const uy = Math.sin(custom.heading);
    return {
      pos,
      ux,
      uy,
      landmark: custom.lookAt ?? [pos[0] + ux * 120, pos[1] + uy * 120],
    };
  }
  const target =
    custom.lookAt ??
    (city.origin && city.landmarks.some((candidate) => candidate.id === "big-ben")
      ? projectLatLon(city.origin, ELIZABETH_TOWER_AT)
      : undefined);
  if (target) {
    const dx = target[0] - pos[0];
    const dy = target[1] - pos[1];
    const len = Math.hypot(dx, dy);
    const ux = len > 1e-4 ? dx / len : 1;
    const uy = len > 1e-4 ? dy / len : 0;
    return { pos, ux, uy, landmark: target };
  }
  return { pos, ux: 1, uy: 0, landmark: [pos[0] + 120, pos[1]] };
}

/** Places the podium in Westminster facing Big Ben when present, or a clean street spot in other maps. */
export function resolvePodiumAnchor(
  city: Pick<CityData, "origin" | "landmarks" | "spawnPoints"> & Partial<Pick<CityData, "podium">>,
  groundAt: (x: number, y: number) => number,
): PodiumAnchor {
  const custom = customPodiumBasis(city);
  if (custom) {
    return {
      x: custom.pos[0],
      y: custom.pos[1],
      z: groundAt(custom.pos[0], custom.pos[1]),
      rotationY: Math.atan2(-custom.ux, custom.uy),
      landmark: custom.landmark,
    };
  }
  let pos: Vec2;
  let landmark: Vec2;
  if (city.landmarks.some((candidate) => candidate.id === "big-ben")) {
    pos = WESTMINSTER_PODIUM_POS;
    landmark = projectLatLon(city.origin, ELIZABETH_TOWER_AT);
  } else {
    landmark = city.landmarks[0]?.position ?? [0, 0];
    const spawn = city.spawnPoints.find(
      (point) => Math.hypot(point[0] - landmark[0], point[1] - landmark[1]) >= 20,
    );
    pos = spawn ?? [landmark[0] - 45, landmark[1]];
  }
  const dx = landmark[0] - pos[0];
  const dy = landmark[1] - pos[1];
  const len = Math.hypot(dx, dy);
  const ux = len > 1e-4 ? dx / len : 1;
  const uy = len > 1e-4 ? dy / len : 0;
  // Local -Z in Three.js world space equals (sin(rotY), 0, cos(rotY)) -> maps to (-ux, uy) in world XZ.
  const rotationY = Math.atan2(-ux, uy);
  return {
    x: pos[0],
    y: pos[1],
    z: groundAt(pos[0], pos[1]),
    rotationY,
    landmark,
  };
}

/** Reserves Westminster podium, camera corridor, and Big Ben sightline so street props never block the view. */
export function podiumKeepouts(
  city: Pick<CityData, "landmarks"> & Partial<Pick<CityData, "origin" | "podium">>,
): PodiumKeepout[] {
  if (city.podium) {
    if (city.podium.keepouts) return city.podium.keepouts;
    const basis = customPodiumBasis(city)!;
    return derivePodiumKeepouts(basis.pos, basis.ux, basis.uy);
  }
  if (!city.landmarks.some((landmark) => landmark.id === "big-ben")) return [];
  return [
    { position: WESTMINSTER_PODIUM_POS, radius: 17 },
    { position: WESTMINSTER_CAMERA_POS, radius: 12 },
    { position: WESTMINSTER_SIGHTLINE_POS, radius: 11 },
  ];
}

/** Returns true when a prop disc at `(x, y)` with `radius` overlaps any podium keepout zone. */
export function inPodiumKeepout(
  x: number,
  y: number,
  radius: number,
  keepouts: readonly PodiumKeepout[],
): boolean {
  for (const zone of keepouts) {
    if (Math.hypot(x - zone.position[0], y - zone.position[1]) < zone.radius + radius) {
      return true;
    }
  }
  return false;
}

/** Computes the local car drift-in pose at elapsed podium seconds for staggered #1 -> #2 -> #3 entry. */
export function podiumCarDriftPose(
  slot: PodiumSlot,
  elapsed: number,
  reducedMotion: boolean,
): PodiumCarDriftPose {
  if (reducedMotion || elapsed >= slot.driftDelay + slot.driftDuration) {
    return {
      x: slot.carX,
      z: slot.carZ,
      yaw: slot.carYaw,
      forward: 0,
      steer: 0,
      braking: false,
      drifting: false,
      slip: 0,
      settled: true,
      visible: true,
    };
  }
  if (elapsed < slot.driftDelay) {
    return {
      x: slot.driftStart[0],
      z: slot.driftStart[1],
      yaw: slot.carYaw,
      forward: 0,
      steer: 0,
      braking: false,
      drifting: false,
      slip: 0,
      settled: false,
      visible: false,
    };
  }
  const u = (elapsed - slot.driftDelay) / slot.driftDuration;
  const inv = 1 - u;
  const s = 1 - Math.pow(inv, 2.4);
  const dsDu = 2.4 * Math.pow(inv, 1.4);
  const sInv = 1 - s;

  const [p0x, p0z] = slot.driftStart;
  const [p1x, p1z] = slot.driftControl;
  const p2x = slot.carX;
  const p2z = slot.carZ;

  const x = sInv * sInv * p0x + 2 * sInv * s * p1x + s * s * p2x;
  const z = sInv * sInv * p0z + 2 * sInv * s * p1z + s * s * p2z;

  const dxdS = 2 * sInv * (p1x - p0x) + 2 * s * (p2x - p1x);
  const dzdS = 2 * sInv * (p1z - p0z) + 2 * s * (p2z - p1z);
  const vx = (dxdS * dsDu) / slot.driftDuration;
  const vz = (dzdS * dsDu) / slot.driftDuration;

  const forward = Math.hypot(vx, vz);
  const travelYaw = forward > 1e-4 ? Math.atan2(-vz, vx) : slot.carYaw;
  const blend = u * u * (3 - 2 * u);
  const extraSlip = Math.sin(u * Math.PI) * Math.sqrt(inv) * 0.52 * slot.driftSpinSign;
  const yaw = travelYaw + wrapAngle(slot.carYaw - travelYaw) * blend + extraSlip;
  const slipAngle = wrapAngle(yaw - travelYaw);
  const steer = Math.max(-1, Math.min(1, -slipAngle * 1.4));
  const drifting = u > 0.12 && u < 0.92;
  const braking = u > 0.35 && u < 0.96;
  const slip = drifting ? Math.min(0.85, Math.sin(u * Math.PI) * 0.85) : 0;

  return {
    x,
    z,
    yaw,
    forward,
    steer,
    braking,
    drifting,
    slip,
    settled: false,
    visible: true,
  };
}

/** Frames winners + drifting cars above the bottom Results Card with Big Ben visible behind them. */
export function podiumCameraFrame(width: number, height: number): PodiumCameraFrame {
  const safeHeight = Math.max(1, height);
  const aspect = Math.max(0.4, width / safeHeight);
  if (aspect < 1.2) {
    const distance = Math.min(24, 15.0 / Math.max(0.5, aspect));
    return {
      fov: 58,
      position: [0, 2.1, distance],
      target: [0, 3.2, 0],
    };
  }
  if (safeHeight <= 500 && aspect >= 1.7) {
    return {
      fov: 58,
      position: [0, 2.0, 13.8],
      target: [0, 3.1, 0],
    };
  }
  return {
    fov: 56,
    position: [0, 2.0, 12.5],
    target: [0, 3.2, 0],
  };
}

const CRANE_SECONDS = 1.55;

/**
 * Adds a sweeping crane intro and gentle broadcast parallax over `podiumCameraFrame`.
 */
export function podiumCameraShot(
  width: number,
  height: number,
  elapsed: number,
  reducedMotion: boolean,
  skipCrane = false,
): PodiumCameraFrame {
  const base = podiumCameraFrame(width, height);
  if (reducedMotion) return base;
  const t = Math.min(1, Math.max(0, elapsed / CRANE_SECONDS));
  if (skipCrane) {
    const swayWeight = t * t * (3 - 2 * t);
    const swayX = Math.sin(elapsed * 0.45) * 0.65 * swayWeight;
    const swayY = Math.sin(elapsed * 0.32) * 0.1 * swayWeight;
    return {
      fov: base.fov,
      position: [base.position[0] + swayX, base.position[1] + swayY, base.position[2]],
      target: [...base.target],
    };
  }
  const inv = 1 - t;
  const easeOut = inv * inv * inv;
  const swayWeight = 1 - easeOut;
  const swayX = Math.sin(elapsed * 0.45) * 0.65 * swayWeight;
  const swayY = Math.sin(elapsed * 0.32) * 0.1 * swayWeight;
  return {
    fov: base.fov + 4.0 * easeOut,
    position: [
      base.position[0] - 3.0 * easeOut + swayX,
      base.position[1] + 1.55 * easeOut + swayY,
      base.position[2] + 3.6 * easeOut,
    ],
    target: [
      base.target[0] + 0.4 * easeOut,
      base.target[1] + 0.25 * easeOut,
      base.target[2] - 1.2 * easeOut,
    ],
  };
}

/**
 * Duration (in seconds) of the aerial swoop from the player's cab to the Westminster podium.
 */
export function podiumFlightDuration(distance: number, reducedMotion: boolean): number {
  if (reducedMotion || distance < 8) return 0;
  return Math.min(1.85, Math.max(1.15, 1.05 + distance / 420));
}

/**
 * Computes a rooftop-clearing parabolic camera flyover from the player's final car camera pose to Westminster.
 */
export function podiumFlightCamera(
  start: PodiumCameraFlightStart,
  destPos: readonly [number, number, number],
  destTarget: readonly [number, number, number],
  destFov: number,
  progress: number,
): PodiumCameraFrame {
  const t = Math.min(1, Math.max(0, progress));
  const s = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const targetEase = 1 - Math.pow(1 - t, 2.4);
  const dist = Math.hypot(destPos[0] - start.position[0], destPos[2] - start.position[2]);
  const apex = Math.min(72, Math.max(10, dist * 0.16));
  const arcY = Math.sin(s * Math.PI) * apex;
  const fovBoost = 10 * Math.sin(s * Math.PI);

  return {
    fov: start.fov + (destFov - start.fov) * s + fovBoost,
    position: [
      start.position[0] + (destPos[0] - start.position[0]) * s,
      start.position[1] + (destPos[1] - start.position[1]) * s + arcY,
      start.position[2] + (destPos[2] - start.position[2]) * s,
    ],
    target: [
      start.target[0] + (destTarget[0] - start.target[0]) * targetEase,
      start.target[1] + (destTarget[1] - start.target[1]) * targetEase,
      start.target[2] + (destTarget[2] - start.target[2]) * targetEase,
    ],
  };
}
