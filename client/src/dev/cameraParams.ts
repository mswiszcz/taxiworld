import {
  CAR_IDS,
  CITIES,
  CITY_MOODS,
  EFFECT_KINDS,
  isCityMood,
  isDayKey,
  type CarId,
  type CityId,
  type CityMood,
} from "@taxiworld/shared";
import type { DeviceTraits, QualityProfile } from "../render/quality.ts";
import type { ProbeBox } from "./lookMetrics.ts";

export type ProfileName = QualityProfile["name"];

export const PROFILE_DEVICES: Record<ProfileName, DeviceTraits> = {
  desktop: { coarsePointer: false, memoryGb: undefined, cores: undefined },
  phone: { coarsePointer: true, memoryGb: 8, cores: 8 },
  low: { coarsePointer: true, memoryGb: 2, cores: 2 },
};

const SHOTS = {
  corner: { x: -67, y: -421, h: 2.4, yaw: -151, pitch: -6, fov: 49 },
  pickup: { x: 40, y: -493, h: 2.1, yaw: -122, pitch: -4, fov: 51 },
  traffic: { x: 244, y: -573, h: 2.4, yaw: 164, pitch: 7, fov: 55 },
  air: { x: -53, y: -630, h: 2.5, yaw: 95, pitch: 7, fov: 45 },
  shortcut: { x: 612, y: 663.5, h: 3, yaw: -158, pitch: 5, fov: 55 },
  fare: { x: 40.25, y: -504.2, h: 1.6, yaw: 150, pitch: -4, fov: 75 },
  water: { x: 244, y: -537, h: 11, yaw: 90, pitch: -19, fov: 50 },
} as const;
export type CameraShot = keyof typeof SHOTS;
export const SHOT_NAMES = Object.keys(SHOTS) as CameraShot[];

export const FX_STAGES = [
  "drift",
  "topdrift",
  "brake",
  "launch",
  "boost",
  "air",
  "landing",
  "pickup",
  "dropoff",
  "coins",
  "route",
  "scrape",
  "clash",
  "splash",
  "cheer",
  "shield",
  "all",
] as const;
export type FxStage = (typeof FX_STAGES)[number];

export const POWER_PREVIEWS = [...EFFECT_KINDS, "traps"] as const;
export type PowerPreview = (typeof POWER_PREVIEWS)[number];

export type ProbeName =
  | "sunlitAsphalt"
  | "shadedAsphalt"
  | "sunlitPavement"
  | "shadedPavement"
  | "sunlitWall"
  | "shadedWall"
  | "skyZenith"
  | "cabRoof"
  | "cabSide";

export const PROBE_FRAME = { width: 1600, height: 900 } as const;

export const PROBES: Record<CameraShot, Partial<Record<ProbeName, ProbeBox>>> = {
  corner: {
    sunlitAsphalt: [1270, 460, 20, 20],
    shadedAsphalt: [1160, 455, 20, 20],
    sunlitPavement: [1450, 460, 20, 20],
    shadedPavement: [150, 566, 20, 20],
    sunlitWall: [578, 308, 20, 20],
    skyZenith: [1522, 90, 20, 20],
    cabRoof: [870, 392, 40, 10],
    cabSide: [1015, 485, 20, 20],
  },
  pickup: {
    shadedAsphalt: [1039, 591, 20, 20],
    sunlitPavement: [311, 689, 20, 20],
    sunlitWall: [839, 194, 20, 20],
    skyZenith: [514, 64, 20, 20],
    cabRoof: [740, 401, 40, 10],
    cabSide: [735, 515, 20, 20],
  },
  traffic: {
    sunlitAsphalt: [500, 850, 20, 20],
    sunlitPavement: [1441, 697, 20, 20],
    sunlitWall: [390, 288, 20, 20],
    shadedWall: [163, 590, 20, 20],
    skyZenith: [810, 20, 20, 20],
    cabRoof: [1000, 616, 40, 12],
    cabSide: [905, 708, 20, 20],
  },
  air: {
    sunlitPavement: [150, 610, 20, 20],
    sunlitWall: [994, 408, 20, 20],
    skyZenith: [264, 0, 20, 20],
    cabSide: [690, 468, 20, 16],
  },
  shortcut: {},
  fare: {},
  water: {},
};

export interface CabPlacement {
  x: number;
  y: number;
  heading: number;
}

export interface CameraParams {
  city: CityId;
  shot?: CameraShot;
  fx?: FxStage;
  power?: PowerPreview;
  car?: CarId;
  exhaust?: number;
  blur?: number;
  day?: string;
  mood?: CityMood;
  cab?: CabPlacement;
  landmark?: string;
  profile: ProfileName;
  x: number;
  y: number;
  h: number;
  yaw: number;
  pitch: number;
  fov: number;
}

export const PROFILE_NAMES: readonly ProfileName[] = ["desktop", "phone", "low"];

export const CAMERA_DEFAULTS: CameraParams = {
  city: "london",
  profile: "desktop",
  x: 0,
  y: 0,
  h: 40,
  yaw: 0,
  pitch: -20,
  fov: 65,
};

const LIMITS = {
  h: [0.5, 600],
  pitch: [-89, 89],
  fov: [15, 120],
} as const;

function clamp(value: number, [low, high]: readonly [number, number]): number {
  return Math.min(high, Math.max(low, value));
}

function numberParam(query: URLSearchParams, key: keyof CameraParams, fallback: number): number {
  const raw = query.get(key);
  if (raw === null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Camera parameter "${key}" is not a number: ${raw}`);
  return value;
}

function choice<T extends string>(
  query: URLSearchParams,
  key: keyof CameraParams,
  options: readonly T[],
  fallback: T,
): T {
  const raw = query.get(key);
  if (raw === null) return fallback;
  const found = options.find((option) => option === raw);
  if (!found) throw new Error(`Camera parameter "${key}" must be one of ${options.join(", ")}`);
  return found;
}

function dayParam(query: URLSearchParams): string | undefined {
  const raw = query.get("day");
  return raw !== null && isDayKey(raw) ? raw : undefined;
}

function moodParam(query: URLSearchParams): CityMood | undefined {
  const raw = query.get("mood");
  if (raw === null || raw.trim() === "") return undefined;
  if (!isCityMood(raw)) {
    throw new Error(`Camera parameter "mood" must be one of ${CITY_MOODS.join(", ")}`);
  }
  return raw;
}

function cabParam(query: URLSearchParams): CabPlacement | undefined {
  const raw = query.get("cab");
  if (raw === null) return undefined;
  const parts = raw.split(",").map((part) => (part.trim() === "" ? NaN : Number(part)));
  if (parts.length !== 3 || !parts.every(Number.isFinite)) {
    throw new Error(`Camera parameter "cab" must be x,y,heading: ${raw}`);
  }
  const [x, y, heading] = parts as [number, number, number];
  return { x, y, heading: wrapDegrees(heading) };
}

function landmarkParam(query: URLSearchParams): string | undefined {
  const raw = query.get("landmark")?.trim();
  return raw ? raw : undefined;
}

function wrapDegrees(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180;
}

export function parseCameraParams(search: string): CameraParams {
  const query = new URLSearchParams(search);
  const shot = choice(query, "shot", ["free", ...SHOT_NAMES], "free");
  const fx = choice(query, "fx", ["none", ...FX_STAGES], "none");
  if (fx !== "none" && shot === "free") {
    throw new Error(`Camera fx "${fx}" needs a capture shot`);
  }
  const power = choice(query, "power", ["none", ...POWER_PREVIEWS], "none");
  if (power !== "none" && shot === "free") {
    throw new Error(`Camera power "${power}" needs a capture shot`);
  }
  const car = choice(query, "car", CAR_IDS, "cabbie");
  if (car !== "cabbie" && shot === "free") {
    throw new Error(`Camera car "${car}" needs a capture shot`);
  }
  const exhaust = numberParam(query, "exhaust", 0);
  if (exhaust !== 0 && exhaust !== 1) throw new Error(`Camera exhaust must be 0 or 1: ${exhaust}`);
  const city = choice(query, "city", CITIES, CAMERA_DEFAULTS.city);
  if (shot !== "free" && city !== "london") {
    throw new Error(`Camera shot "${shot}" uses the full "london" city`);
  }
  const cab = cabParam(query);
  if (cab && shot !== "free") throw new Error(`Camera shot "${shot}" places its own cab`);
  const view = shot === "free" ? CAMERA_DEFAULTS : SHOTS[shot];
  const day = dayParam(query);
  const mood = moodParam(query);
  const blur = numberParam(query, "blur", 0);
  const landmark = landmarkParam(query);
  if (landmark && shot !== "free")
    throw new Error(`Camera shot "${shot}" has its own landmark mask`);
  return {
    city,
    ...(shot === "free" ? {} : { shot }),
    ...(fx === "none" ? {} : { fx }),
    ...(power === "none" ? {} : { power }),
    ...(car === "cabbie" ? {} : { car }),
    ...(exhaust === 0 ? {} : { exhaust }),
    ...(blur > 0 ? { blur: clamp(blur, [0, 1]) } : {}),
    ...(day ? { day } : {}),
    ...(mood ? { mood } : {}),
    ...(cab ? { cab } : {}),
    ...(landmark ? { landmark } : {}),
    profile: choice(query, "profile", PROFILE_NAMES, CAMERA_DEFAULTS.profile),
    x: numberParam(query, "x", view.x),
    y: numberParam(query, "y", view.y),
    h: clamp(numberParam(query, "h", view.h), LIMITS.h),
    yaw: wrapDegrees(numberParam(query, "yaw", view.yaw)),
    pitch: clamp(numberParam(query, "pitch", view.pitch), LIMITS.pitch),
    fov: clamp(numberParam(query, "fov", view.fov), LIMITS.fov),
  };
}

export function cameraSearch(params: CameraParams): string {
  const round = (value: number): string => String(Math.round(value * 10) / 10);
  const query = new URLSearchParams({
    city: params.city,
    profile: params.profile,
    x: round(params.x),
    y: round(params.y),
    h: round(params.h),
    yaw: round(params.yaw),
    pitch: round(params.pitch),
    fov: round(params.fov),
  });
  if (params.shot) query.set("shot", params.shot);
  if (params.fx) query.set("fx", params.fx);
  if (params.power) query.set("power", params.power);
  if (params.car) query.set("car", params.car);
  if (params.exhaust) query.set("exhaust", String(params.exhaust));
  if (params.blur) query.set("blur", round(params.blur));
  if (params.day) query.set("day", params.day);
  if (params.mood) query.set("mood", params.mood);
  if (params.cab) {
    const { x, y, heading } = params.cab;
    query.set("cab", [x, y, heading].map(round).join(","));
  }
  if (params.landmark) query.set("landmark", params.landmark);
  return query.toString();
}

export function steer(params: CameraParams, dyaw: number, dpitch: number): CameraParams {
  return {
    ...params,
    yaw: wrapDegrees(params.yaw + dyaw),
    pitch: clamp(params.pitch + dpitch, LIMITS.pitch),
  };
}

export function fly(
  params: CameraParams,
  forward: number,
  right: number,
  up: number,
): CameraParams {
  const yaw = (params.yaw * Math.PI) / 180;
  return {
    ...params,
    x: params.x + forward * Math.cos(yaw) + right * Math.sin(yaw),
    y: params.y + forward * Math.sin(yaw) - right * Math.cos(yaw),
    h: clamp(params.h + up, LIMITS.h),
  };
}
