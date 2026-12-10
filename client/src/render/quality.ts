import type { FxCost } from "./vfx/fxBudget.ts";

export interface CrowdQuality {
  limit: number;
  nearDistance: number;
  castShadow: boolean;
  radius?: number;
  focusLead?: number;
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
  userAgent?: string | undefined;
  renderer?: string | undefined;
  devicePixelRatio?: number | undefined;
}

const PROFILES: Record<QualityProfile["name"], QualityProfile> = {
  desktop: {
    name: "desktop",
    maxPixelRatio: 1.75,
    minPixelRatio: 1,
    crowd: { limit: 180, nearDistance: 45, castShadow: true, radius: 100, focusLead: 25 },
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
    crowd: { limit: 105, nearDistance: 30, castShadow: false, radius: 85, focusLead: 22 },
    antialias: true,
    shadowMapSize: 1024,
    fogFar: 500,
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
    crowd: { limit: 60, nearDistance: 20, castShadow: false, radius: 75, focusLead: 18 },
    antialias: false,
    shadowMapSize: 0,
    fogFar: 370,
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
const WEAK_DESKTOP_MEMORY_GB = 4;
const VERY_WEAK_DESKTOP_CORES = 2;

export function isChromeOs(userAgent?: string): boolean {
  return /\bCrOS\b/i.test(userAgent ?? "");
}

export function isSoftwareRenderer(renderer?: string): boolean {
  return /(swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render)/i.test(
    renderer ?? "",
  );
}

export function isLowEndIntegratedGpu(renderer?: string): boolean {
  return /(intel.*(uhd|hd)(\s+graphics)?\s*(4\d\d|5\d\d|60\d|61\d)|celeron|mali-4\d\d|mali-t7\d\d|adreno\s*\(tm\)\s*[34]\d\d)/i.test(
    renderer ?? "",
  );
}

export function selectQuality(device: DeviceTraits): QualityProfile {
  if (isSoftwareRenderer(device.renderer)) return PROFILES.low;
  const lowEndGpu = isLowEndIntegratedGpu(device.renderer);
  if (!device.coarsePointer) {
    const lowRam = device.memoryGb !== undefined && device.memoryGb <= WEAK_DESKTOP_MEMORY_GB;
    const veryFewCores = device.cores !== undefined && device.cores <= VERY_WEAK_DESKTOP_CORES;
    if (isChromeOs(device.userAgent)) {
      return veryFewCores || lowRam || lowEndGpu ? PROFILES.low : PROFILES.phone;
    }
    if (veryFewCores || lowRam || lowEndGpu) return PROFILES.low;
    if (device.cores !== undefined && device.cores <= WEAK_CORES) return PROFILES.phone;
    return PROFILES.desktop;
  }
  const weak =
    (device.memoryGb !== undefined && device.memoryGb <= WEAK_MEMORY_GB) ||
    (device.cores !== undefined && device.cores <= WEAK_CORES) ||
    lowEndGpu;
  if (weak) return PROFILES.low;
  return (device.devicePixelRatio ?? 1) >= 2
    ? { ...PROFILES.phone, antialias: false }
    : PROFILES.phone;
}

let cachedRenderer: string | null | undefined;

export function probeWebglRenderer(): string | undefined {
  if (cachedRenderer !== undefined) return cachedRenderer ?? undefined;
  cachedRenderer = null;
  if (typeof document === "undefined") return undefined;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return undefined;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const raw = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    cachedRenderer = typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    cachedRenderer = null;
  }
  return cachedRenderer ?? undefined;
}

export function deviceTraits(): DeviceTraits {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    memoryGb: nav.deviceMemory,
    cores: nav.hardwareConcurrency || undefined,
    userAgent: nav.userAgent || undefined,
    renderer: probeWebglRenderer(),
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}
