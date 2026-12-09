import type { FxCost } from "./vfx/fxBudget.ts";

export interface CrowdQuality {
  limit: number;
  nearDistance: number;
  castShadow: boolean;
}

export interface QualityProfile {
  name: "desktop" | "phone" | "low";
  maxPixelRatio: number;
  minPixelRatio: number;
  crowd: CrowdQuality;
  antialias: boolean;
  shadowMapSize: number;
  fogFar: number;
  post: PostLevel;
  vfx: number;
  fxBudget: FxCost;
  fxPools: FxPoolSizes;
  facadeTile: number;
  propAtlas: PropAtlasSize;
  vehicleAtlas: VehicleAtlasSize;
  packAtlas: PackAtlasSize;
  groundTexture: number;
  anisotropy: number;
  groundAnisotropy: number;
  skyTexture: SkyTextureSize;
  fullCabBuilds: number;
  trafficWheelRange: number;
}

export interface FxPoolSizes {
  smoke: number;
  sparks: number;
  skids: number;
  debris: number;
}

export type PostLevel = "full" | "off";
export type PropAtlasSize = 1024 | 512 | 256;
export type VehicleAtlasSize = 512 | 256;
export type PackAtlasSize = 1024 | 512;
export type SkyTextureSize = 4096 | 2048;

export interface DeviceTraits {
  coarsePointer: boolean;
  memoryGb: number | undefined;
  cores: number | undefined;
}

const PROFILES: Record<QualityProfile["name"], QualityProfile> = {
  desktop: {
    name: "desktop",
    maxPixelRatio: 1.75,
    minPixelRatio: 1,
    crowd: { limit: 140, nearDistance: 45, castShadow: true },
    antialias: true,
    shadowMapSize: 2048,
    fogFar: 850,
    post: "full",
    vfx: 1,
    fxBudget: { calls: 14, triangles: 12_000 },
    fxPools: { smoke: 120, sparks: 120, skids: 600, debris: 49 },
    facadeTile: 512,
    propAtlas: 1024,
    vehicleAtlas: 512,
    packAtlas: 1024,
    groundTexture: 1024,
    anisotropy: 16,
    groundAnisotropy: 16,
    skyTexture: 4096,
    fullCabBuilds: 10,
    trafficWheelRange: 40,
  },
  phone: {
    name: "phone",
    maxPixelRatio: 1.5,
    minPixelRatio: 0.75,
    crowd: { limit: 75, nearDistance: 30, castShadow: false },
    antialias: true,
    shadowMapSize: 1024,
    fogFar: 700,
    post: "off",
    vfx: 0.6,
    fxBudget: { calls: 10, triangles: 6000 },
    fxPools: { smoke: 58, sparks: 48, skids: 300, debris: 20 },
    facadeTile: 256,
    propAtlas: 512,
    vehicleAtlas: 512,
    packAtlas: 1024,
    groundTexture: 512,
    anisotropy: 4,
    groundAnisotropy: 8,
    skyTexture: 2048,
    fullCabBuilds: 6,
    trafficWheelRange: 40,
  },
  low: {
    name: "low",
    maxPixelRatio: 1,
    minPixelRatio: 0.75,
    crowd: { limit: 40, nearDistance: 20, castShadow: false },
    antialias: false,
    shadowMapSize: 0,
    fogFar: 550,
    post: "off",
    vfx: 0.35,
    fxBudget: { calls: 8, triangles: 3000 },
    fxPools: { smoke: 58, sparks: 44, skids: 100, debris: 14 },
    facadeTile: 128,
    propAtlas: 256,
    vehicleAtlas: 256,
    packAtlas: 512,
    groundTexture: 256,
    anisotropy: 2,
    groundAnisotropy: 2,
    skyTexture: 2048,
    fullCabBuilds: 4,
    trafficWheelRange: 25,
  },
};

const WEAK_MEMORY_GB = 3;
const WEAK_CORES = 4;

export function selectQuality(device: DeviceTraits): QualityProfile {
  if (!device.coarsePointer) return PROFILES.desktop;
  const weak =
    (device.memoryGb !== undefined && device.memoryGb <= WEAK_MEMORY_GB) ||
    (device.cores !== undefined && device.cores <= WEAK_CORES);
  return weak ? PROFILES.low : PROFILES.phone;
}

export function deviceTraits(): DeviceTraits {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    memoryGb: nav.deviceMemory,
    cores: nav.hardwareConcurrency || undefined,
  };
}
