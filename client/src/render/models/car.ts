import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  AdditiveBlending,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CARS,
  DEFAULT_PLATE_BG,
  DEFAULT_PLATE_BORDER,
  PLATE_TEXT,
  partNode,
  stuntRotation,
  type AirStuntKind,
  type CabTier,
  type CarId,
  type PaintFinish,
  type PartSlot,
  type Persona,
} from "@taxiworld/shared";
import { DEFAULT_LOOK, type CabLook } from "../../game/cabLook.ts";
import { doorSwing, DOOR_SECONDS } from "../carMotion.ts";
import {
  LEVEL_GROUND,
  TiltFollower,
  axlesFrom,
  type Axles,
  type WheelGround,
} from "../groundTilt.ts";
import { passengerFigure, type Passenger, type Seating } from "../passengers.ts";
import { PersonaFigure } from "../persona/figure.ts";
import type { PersonaKit } from "../persona/kit.ts";
import { BodyDynamics, type PunchKind } from "../suspension.ts";
import { CAB_INTERIOR, cabinLayout, furnishCabin } from "./cabin.ts";
import { modelNode } from "./library.ts";
import { liveryTexture } from "./livery.ts";
import { bakedAo, withVertexAo } from "../vertexAo.ts";
import { withHeroRim } from "../stylizedLighting.ts";
import { measureCab, type CabBounds, type CabSize } from "../cabSize.ts";
import { box, canvasTexture, paint, REFLECTION, reflectSky, withBakedAo } from "./parts.ts";

const MAX_WHEEL_ANGLE = 0.5;
const STEERING_TURN = 1.2;
const STEER_RATE = 10;
const BRAKE_GLOW = 3.8;
const BRAKE_IDLE = 1.35;
const HEADLIGHT_GLOW = 2.8;
const SIGN_GLOW = 1.55;
const DEFAULT_WHEEL_RADIUS = 0.4;

// UV1 horizontal span in world metres (car length + 2 * DECAL_PAD 0.15m) so checker squares stay 1:1.
const LIVERY_UV_SPAN: Record<CarId, number> = {
  cabbie: 5.36,
  roadster: 5.24,
  cruiser: 5.17,
  hatch: 4.63,
  float: 6.17,
  cart: 3.65,
  tuktuk: 3.45,
  icecream: 4.86,
  ecar: 5.32,
  cabrio: 5.35,
  limo: 6.76,
  pickup: 5.91,
};
const WHEELIE_SCALE: Record<CarId, number> = {
  tuktuk: 1.25,
  cart: 1.15,
  pickup: 1.15,
  hatch: 1.1,
  cabbie: 1.05,
  roadster: 1.0,
  cruiser: 1.0,
  cabrio: 1.0,
  ecar: 0.95,
  icecream: 0.9,
  float: 0.85,
  limo: 0.6,
};
const BODY_PIVOT = 0.55;
const BLUR_FROM = 16;
const BLUR_FULL = 30;
const BLUR_SWAP = 0.55;
const DISC_OFFSET = 0.19;
const CENTRED_WHEEL = 0.01;
const REVERSE_GLOW = 3;
const RIM_SCALES = [1, 1.15, 0.86, 1.12] as const;
const SLAMMED_TYRES = 3;
const SLAMMED_DROP = -0.055;
const SLAMMED_CAMBER = 0.085;
const GLASS_OPACITY = 0.5;
const TINTED_OPACITY = 0.72;
const WHEELS = [
  ["wheel_fl", "steer_fl"],
  ["wheel_fr", "steer_fr"],
  ["wheel_rl", undefined],
  ["wheel_rr", undefined],
] as const;
const RUNNING_GEAR = /^(wheel|steer)_/;
const SKIP_SHADOW_PART =
  /^(glass|plate|brake|headlight|reverse|sign|caliper|disc|interior|cabin|seat)/;
const RIM_MATERIALS = new Set(["rim", "chrome"]);

const FINISHES: Record<
  PaintFinish,
  { roughness: number; metalness: number; sheen: number; env: number }
> = {
  gloss: { roughness: 0.28, metalness: 0.1, sheen: 0, env: REFLECTION.paint },
  metallic: { roughness: 0.3, metalness: 0.55, sheen: 0, env: REFLECTION.paint },
  pearl: { roughness: 0.24, metalness: 0.3, sheen: 0.08, env: REFLECTION.paint },
  matte: { roughness: 0.85, metalness: 0, sheen: 0, env: REFLECTION.paint },
  chrome: { roughness: 0.1, metalness: 0.96, sheen: 0, env: 2.0 },
  carbon: { roughness: 0.3, metalness: 0.32, sheen: 0.04, env: REFLECTION.paint },
  chameleon: { roughness: 0.16, metalness: 0.72, sheen: 0.12, env: 1.5 },
};
const UNDERGLOW_DEFAULT = "#00f0ff";
const SPECTRUM_RATE = 0.22;
const GOLD_PAINT = reflectSky(paint("#d9a930", 0.25, 0.85), REFLECTION.paint);
const CHROME = reflectSky(paint("#e3e7ec", 0.2, 0.9), REFLECTION.chrome);
const ROYAL_TRIM = new MeshStandardMaterial({
  color: "#9b6bff",
  emissive: "#7a3cff",
  emissiveIntensity: 0.8,
  roughness: 0.3,
  metalness: 0.6,
  flatShading: true,
});
const glasses = new Map<string, MeshStandardMaterial>();

function memo<Key, Value>(cache: Map<Key, Value>, key: Key, make: () => Value): Value {
  let value = cache.get(key);
  if (value === undefined) {
    value = make();
    cache.set(key, value);
  }
  return value;
}
const headlights = new Map<string, MeshStandardMaterial>();
let cabMoodGlow = 1;

export function setCabMoodGlow(scale: number): void {
  cabMoodGlow = Math.max(0.5, scale);
  for (const material of headlights.values()) {
    material.emissiveIntensity = HEADLIGHT_GLOW * cabMoodGlow;
  }
}

export function glassMaterial(tint: string | undefined): MeshStandardMaterial {
  return memo(glasses, tint ?? "", () => {
    const material = reflectSky(
      new MeshStandardMaterial({
        name: "glass",
        color: tint ?? "#0d192b",
        transparent: true,
        opacity: tint ? TINTED_OPACITY : GLASS_OPACITY,
        roughness: 0.05,
        metalness: 0,
        depthWrite: false,
        side: DoubleSide,
      }),
      REFLECTION.glass,
    );
    material.customProgramCacheKey = () => "cab-glass-sheen";
    material.onBeforeCompile = (shader) => {
      if (!shader.fragmentShader.includes("#include <emissivemap_fragment>")) {
        throw new Error(
          "Glass sheen patch expects #include <emissivemap_fragment> in the fragment shader",
        );
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 glassEye = normalize(vViewPosition);
        vec3 glassNorm = normalize(normal);
        float glassFresnel = pow(1.0 - abs(dot(glassNorm, glassEye)), 2.5);
        vec3 glassRefl = reflect(-glassEye, glassNorm);
        float glassStreak = smoothstep(0.62, 0.92, dot(normalize(glassRefl), normalize(vec3(0.45, 0.82, 0.35))));
        totalEmissiveRadiance += vec3(0.45, 0.72, 1.0) * glassFresnel * 0.38 + vec3(0.75, 0.92, 1.0) * glassStreak * 0.22;`,
      );
    };
    return material;
  });
}

function headlight(tint: string | undefined): MeshStandardMaterial {
  return memo(
    headlights,
    tint ?? "",
    () =>
      new MeshStandardMaterial({
        name: "light_head",
        color: tint ?? "#fff6d8",
        emissive: tint ?? "#fff0c0",
        emissiveIntensity: HEADLIGHT_GLOW * cabMoodGlow,
        roughness: 0.3,
        flatShading: true,
      }),
  );
}

export interface CarFrame {
  forward: number;
  heading: number;
  z: number;
  steer: number;
  braking: boolean;
  reversing: boolean;
  airborne: boolean;
  drifting: boolean;
  boosting?: boolean;
  stunt?: AirStuntKind;
  stuntProgress?: number;
  ground: WheelGround;
}

export const PARKED: CarFrame = {
  forward: 0,
  heading: 0,
  z: 0,
  steer: 0,
  braking: false,
  reversing: false,
  airborne: false,
  drifting: false,
  boosting: false,
  ground: LEVEL_GROUND,
};

export interface SeatedDriver {
  persona: Persona;
  kit: PersonaKit;
}

export interface CarRig extends CabBounds {
  root: Group;
  body: Object3D;
  lateral: number;
  axles: Axles;
  passengerSeats: Matrix4[];
  driverSeat: Matrix4 | undefined;
  driver: PersonaFigure | undefined;
  update(dt: number, frame: CarFrame): void;
  seat(passengers: Seating): void;
  punch(kind: PunchKind, strength?: number): void;
  celebrate(): void;
  swingDoor(): void;
  dispose(): void;
}

const plates = new Map<string, MeshStandardMaterial>();
const plateUvs = new WeakSet<BufferGeometry>();
const signs = new Map<string, MeshStandardMaterial>();
let blurMap: Texture | undefined;

function blurTexture(): Texture {
  blurMap ??= canvasTexture(256, (context) => {
    const hub = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    hub.addColorStop(0, "rgba(235,238,245,0.95)");
    hub.addColorStop(0.2, "rgba(170,176,188,0.85)");
    hub.addColorStop(0.58, "rgba(120,126,138,0.8)");
    hub.addColorStop(0.62, "rgba(34,34,40,0.95)");
    hub.addColorStop(0.97, "rgba(26,26,30,0.95)");
    hub.addColorStop(1, "rgba(26,26,30,0)");
    context.fillStyle = hub;
    context.fillRect(0, 0, 256, 256);
    context.lineWidth = 4;
    for (const [radius, alpha] of [
      [44, 0.5],
      [60, 0.3],
      [88, 0.25],
      [104, 0.2],
    ] as const) {
      context.strokeStyle = `rgba(255,255,255,${alpha})`;
      context.beginPath();
      context.arc(128, 128, radius, 0, Math.PI * 2);
      context.stroke();
    }
  });
  return blurMap;
}

export interface PlateColors {
  bg: string;
  border: string;
  text: string;
}

function isDarkHex(hex: string): boolean {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return false;
  const value = parseInt(match[1]!, 16);
  const r = (value >> 16) & 0xff;
  const g = (value >> 8) & 0xff;
  const b = value & 0xff;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 130;
}

export function plateColors(look: Pick<CabLook, "plateBg" | "plateBorder">): PlateColors {
  const bg = look.plateBg ?? DEFAULT_PLATE_BG;
  const border = look.plateBorder ?? DEFAULT_PLATE_BORDER;
  const text = isDarkHex(bg) ? "#f5f7fa" : "#1b1b1f";
  return { bg, border, text };
}

function plateTexture(colors: PlateColors): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = colors.bg;
    context.fillRect(0, 0, 512, 128);
    context.strokeStyle = colors.border;
    context.lineWidth = 12;
    context.strokeRect(6, 6, 500, 116);
    context.globalAlpha = 0.45;
    context.lineWidth = 3;
    context.strokeRect(18, 18, 476, 92);
    context.globalAlpha = 1;
    context.fillStyle = colors.text;
    context.font = "900 68px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(PLATE_TEXT, 256, 68, 444);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function plateMaterial(look: Pick<CabLook, "plateBg" | "plateBorder">): MeshStandardMaterial {
  const colors = plateColors(look);
  return memo(
    plates,
    `${colors.bg}|${colors.border}`,
    () =>
      new MeshStandardMaterial({
        name: "plate",
        map: plateTexture(colors),
        roughness: 0.5,
        flatShading: true,
      }),
  );
}

function mapPlate(geometry: BufferGeometry): void {
  if (plateUvs.has(geometry)) return;
  const position = geometry.getAttribute("position");
  const point = new Vector3();
  const plates = { front: new Box3(), rear: new Box3() };
  const sideOf = (i: number) => (position.getX(i) > 0 ? plates.front : plates.rear);
  for (let i = 0; i < position.count; i++) {
    sideOf(i).expandByPoint(point.fromBufferAttribute(position, i));
  }
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const { min, max } = sideOf(i);
    const z = position.getZ(i);
    const width = max.z - min.z || 1;
    uv[i * 2] = position.getX(i) > 0 ? (max.z - z) / width : (z - min.z) / width;
    uv[i * 2 + 1] = (position.getY(i) - min.y) / (max.y - min.y || 1);
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  plateUvs.add(geometry);
}

function trimMaterial(tier: CabTier): Material | undefined {
  if (tier === "royal") return ROYAL_TRIM;
  return tier === "plain" ? undefined : CHROME;
}

const CAR_PAINT_PATCHED = new WeakSet<MeshStandardMaterial>();

function applyCarPaintShader(material: MeshStandardMaterial): MeshStandardMaterial {
  withHeroRim(material);
  if (CAR_PAINT_PATCHED.has(material)) return material;
  CAR_PAINT_PATCHED.add(material);
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${prevKey ? prevKey.call(material) : ""}|cab-coat`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);
    if (!shader.fragmentShader.includes("#include <emissivemap_fragment>")) {
      throw new Error("Car paint patch expects #include <emissivemap_fragment>");
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      {
        vec3 coatEye = normalize(vViewPosition);
        vec3 coatNorm = normalize(normal);
        float coatNdotV = saturate(abs(dot(coatNorm, coatEye)));
        float coatFresnel = pow(1.0 - coatNdotV, 3.8);
        float bevelEdge = clamp(length(fwidth(coatNorm)) * 1.15, 0.0, 0.22);
        totalEmissiveRadiance += vec3(0.85, 0.90, 1.0) * coatFresnel * 0.07
          + vec3(1.0, 0.96, 0.86) * bevelEdge * (0.30 + 0.70 * coatNdotV) * 0.06;
      }`,
    );
  };
  return material;
}

function applyTaillightShader(material: MeshStandardMaterial): void {
  material.customProgramCacheKey = () => "cab-taillight-lens";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLampLocal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLampLocal = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLampLocal;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          vec3 lensEye = normalize(vViewPosition);
          vec3 lensNorm = normalize(normal);
          float lensNdotV = saturate(abs(dot(lensNorm, lensEye)));
          float lensFresnel = pow(1.0 - lensNdotV, 2.6);
          float lensHot = pow(lensNdotV, 1.4);
          float lensRib = 0.86 + 0.14 * sin(vLampLocal.y * 45.0) * sin(vLampLocal.z * 30.0);
          diffuseColor.rgb *= mix(0.45, 1.0, pow(lensNdotV, 0.65)) * lensRib;
          totalEmissiveRadiance = totalEmissiveRadiance * (0.65 + 0.85 * lensHot) * lensRib
            + vec3(1.0, 0.35, 0.12) * lensFresnel * 0.45;
        }`,
      );
  };
}

function applyChameleonShader(material: MeshStandardMaterial): void {
  material.customProgramCacheKey = () => "chameleon_v1";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      float fresnel = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.1);
      vec3 shift = mix(vec3(0.08, 0.92, 0.88), vec3(0.95, 0.22, 0.85), clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.48 + shift * 0.78, fresnel * 0.72);
      #include <dithering_fragment>
      `,
    );
  };
}

let cachedGlowTexture: Texture | undefined;

function underglowTexture(): Texture {
  if (cachedGlowTexture) return cachedGlowTexture;
  const texture = canvasTexture(128, (context) => {
    const grad = context.createRadialGradient(64, 64, 14, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,255,255,0.95)");
    grad.addColorStop(0.42, "rgba(255,255,255,0.72)");
    grad.addColorStop(0.76, "rgba(255,255,255,0.22)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = grad;
    context.fillRect(0, 0, 128, 128);
  });
  texture.colorSpace = SRGBColorSpace;
  cachedGlowTexture = texture;
  return texture;
}

const rimPaints = new Map<string, MeshStandardMaterial>();
const caliperPaints = new Map<string, MeshStandardMaterial>();

function rimPaintMaterial(hex: string): MeshStandardMaterial {
  return memo(rimPaints, hex, () => {
    const isChrome = hex.toLowerCase() === "#dce4ee";
    return withVertexAo(
      reflectSky(paint(hex, isChrome ? 0.14 : 0.26, isChrome ? 0.94 : 0.75), REFLECTION.chrome),
    );
  });
}

function caliperMaterial(hex: string): MeshStandardMaterial {
  return memo(caliperPaints, hex, () =>
    withVertexAo(
      new MeshStandardMaterial({
        name: `caliper_${hex}`,
        color: hex,
        emissive: new Color(hex),
        emissiveIntensity: 0.14,
        roughness: 0.32,
        metalness: 0.42,
        flatShading: true,
      }),
    ),
  );
}

function bodyPaint(carId: CarId, tier: CabTier, look: CabLook): MeshStandardMaterial {
  if (tier === "gold" || tier === "royal") return applyCarPaintShader(GOLD_PAINT);
  const finish = FINISHES[look.finish];
  const base = reflectSky(
    paint(look.paint ?? CARS[carId].color, finish.roughness, finish.metalness),
    finish.env,
  );
  if (look.finish === "chameleon") {
    const cloned = withHeroRim(withVertexAo(reflectSky(base.clone(), finish.env)));
    applyChameleonShader(cloned);
    return cloned;
  }
  if (look.finish !== "matte") applyCarPaintShader(base);
  return base;
}

function liveryPaint(carId: CarId, tier: CabTier, look: CabLook): MeshStandardMaterial {
  const base = bodyPaint(carId, tier, look);
  const finish = FINISHES[look.finish];
  const material = reflectSky(base.clone(), finish.env);
  material.name = "paint_livery";
  material.map = liveryTexture(`#${base.color.getHexString()}`, look.decals, {
    carbon: look.finish === "carbon",
    wrap: look.decalWrap,
    length: LIVERY_UV_SPAN[carId],
    bandInset: carId === "cart" ? 0.52 : carId === "tuktuk" ? 0.28 : 0.22,
  });
  material.color.set("#ffffff");
  material.emissive.copy(base.color).multiplyScalar(finish.sheen);
  if (look.finish === "chameleon") {
    withHeroRim(material);
    applyChameleonShader(material);
  } else if (look.finish !== "matte") {
    applyCarPaintShader(material);
  }
  return material;
}

function fitParts(model: Object3D, parts: Readonly<Record<PartSlot, number>>): void {
  const spares: Object3D[] = [];
  model.traverse((node) => {
    const [slot, variant] = partNode(node.name) ?? [];
    if (!slot) return;
    if (variant !== parts[slot]) spares.push(node);
    else if (slot === "rims")
      node.scale.set(RIM_SCALES[parts.tyres] ?? 1, RIM_SCALES[parts.tyres] ?? 1, 1);
  });
  for (const node of spares) node.removeFromParent();
}

function mergeParts(model: Object3D): BufferGeometry[] {
  const body = model.getObjectByName("body");
  if (!body) return [];
  model.updateMatrixWorld(true);
  const parts: Object3D[] = [];
  model.traverse((node) => {
    if (partNode(node.name)) parts.push(node);
  });
  const pieces = new Map<Mesh, { geometries: BufferGeometry[]; nodes: Mesh[] }>();
  for (const part of parts) {
    const host = part.parent === model ? body : part.parent!;
    const targets = new Map<string, Mesh>();
    for (const node of [host, ...host.children]) {
      if (node instanceof Mesh && !partNode(node.name)) {
        targets.set((node.material as Material).name, node);
      }
    }
    part.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const name = (node.material as Material).name;
      const target = targets.get(name);
      if (!target || name === "plate") return;
      const relative = target.matrixWorld.clone().invert().multiply(node.matrixWorld);
      const piece = (node.geometry as BufferGeometry).clone().applyMatrix4(relative);
      const merge = pieces.get(target) ?? {
        geometries: [target.geometry as BufferGeometry],
        nodes: [],
      };
      merge.geometries.push(piece);
      merge.nodes.push(node);
      pieces.set(target, merge);
    });
  }
  const owned: BufferGeometry[] = [];
  for (const [target, { geometries, nodes }] of pieces) {
    const geometry = mergeGeometries(geometries);
    for (const piece of geometries.slice(1)) piece.dispose();
    if (!geometry) continue;
    target.geometry = geometry;
    owned.push(geometry);
    for (const node of nodes) node.removeFromParent();
  }
  return owned;
}

function underDoor(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) {
    if (node.name === "door_l") return true;
  }
  return false;
}

function carryAo(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry as BufferGeometry;
    const matName = (node.material as Material | undefined)?.name;
    const ao = geometry.getAttribute("ao") ?? bakedAo(geometry);
    if (underDoor(node) || matName === "interior" || matName === "cab_interior") {
      for (let i = 0; i < ao.count; i++) {
        if (ao.getX(i) < 0.55) ao.setX(i, 0.55);
      }
    }
    if (!geometry.getAttribute("ao")) geometry.setAttribute("ao", ao);
  });
}

function shadeWithAo(root: Object3D): void {
  carryAo(root);
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    if (node.material.name !== "glass") node.material = withBakedAo(node.material);
  });
}

function signMaterial(color: string): MeshStandardMaterial {
  return memo(
    signs,
    color,
    () =>
      new MeshStandardMaterial({
        name: "sign",
        color,
        emissive: color,
        emissiveIntensity: SIGN_GLOW,
        roughness: 0.4,
        flatShading: true,
      }),
  );
}

function standIn(carId: CarId): Object3D {
  const model = new Group();
  model.add(box([4, 1.1, 1.9], bodyPaint(carId, "plain", DEFAULT_LOOK), [0, 0.85, 0]));
  return model;
}

const sizes = new Map<CarId, CabSize>();
const FALLBACK_SIZE: CabSize = { height: 2.24, halfWidth: 1.11 };

export function cabSize(carId: CarId): CabSize {
  const known = sizes.get(carId);
  if (known) return known;
  const model = modelNode(carId, carId);
  if (!model) return FALLBACK_SIZE;
  const size = measureCab(model);
  sizes.set(carId, size);
  return size;
}

function wheelRadius(wheel: Object3D | undefined): number {
  if (!wheel) return DEFAULT_WHEEL_RADIUS;
  return new Box3().setFromObject(wheel).getSize(new Vector3()).y / 2 || DEFAULT_WHEEL_RADIUS;
}

export function discSides(wheelZ: number): number[] {
  if (Math.abs(wheelZ) < CENTRED_WHEEL) return [1, -1];
  return [Math.sign(wheelZ)];
}

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

function onChassis(model: Object3D): Group {
  const chassis = new Group();
  chassis.name = "chassis";
  chassis.position.y = BODY_PIVOT;
  const body = new Group();
  body.position.y = -BODY_PIVOT;
  chassis.add(body);
  for (const child of [...model.children]) {
    if (!RUNNING_GEAR.test(child.name)) body.add(child);
  }
  model.add(chassis);
  return chassis;
}

export function takeGlass(root: Object3D): BufferGeometry | undefined {
  root.updateMatrixWorld(true);
  const panes: Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof Mesh && (object.material as Material).name === "glass")
      panes.push(object);
  });
  const parts = panes.map((pane) => {
    const source = pane.geometry as BufferGeometry;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", source.getAttribute("position").clone());
    geometry.setIndex(source.getIndex());
    pane.removeFromParent();
    return geometry.applyMatrix4(pane.matrixWorld).toNonIndexed();
  });
  const merged = parts.length > 0 ? mergeGeometries(parts) : null;
  for (const part of parts) part.dispose();
  merged?.computeVertexNormals();
  return merged ?? undefined;
}

export function buildCar(
  carId: CarId,
  driver: SeatedDriver | undefined,
  tier: CabTier = "plain",
  look: CabLook = DEFAULT_LOOK,
  use: "live" | "baked" = "live",
): CarRig {
  const root = new Group();
  root.name = `car:${carId}`;
  const source = modelNode(carId, carId);
  const model = source ? source.clone() : standIn(carId);
  carryAo(model);
  const { height, halfWidth, halfLength } = measureCab(model);
  fitParts(model, look.parts);
  const owned: { dispose(): void }[] = mergeParts(model);
  root.add(model);
  root.updateMatrixWorld(true);

  const brake = new MeshStandardMaterial({
    name: "light_brake",
    color: "#7a0d0d",
    emissive: "#ff2a2a",
    emissiveIntensity: BRAKE_IDLE,
    flatShading: true,
  });
  applyTaillightShader(brake);
  withVertexAo(brake);
  const reverse = new MeshStandardMaterial({
    name: "light_reverse",
    color: "#f4f1e6",
    emissive: "#ffffff",
    emissiveIntensity: 0,
    roughness: 0.3,
    flatShading: true,
  });
  withVertexAo(reverse);
  owned.push(brake, reverse);
  let livery: MeshStandardMaterial | undefined;
  const painted = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const swaps = (material: Material, object: Mesh): Material | undefined => {
    const { name } = material;
    if (name.startsWith("paint")) {
      const color = bodyPaint(carId, tier, look);
      if (material instanceof MeshStandardMaterial && material.map) {
        let finish = painted.get(material);
        if (!finish) {
          finish = applyCarPaintShader(
            withVertexAo(reflectSky(material.clone(), REFLECTION.paint)),
          );
          finish.color.copy(color.color);
          if (!finish.roughnessMap) finish.roughness = color.roughness;
          if (!finish.metalnessMap) finish.metalness = color.metalness;
          painted.set(material, finish);
          owned.push(finish);
        }
        return finish;
      }
      const decalSpace = (object.geometry as BufferGeometry).getAttribute("uv1");
      if (!decalSpace || typeof document === "undefined") return color;
      if (!livery) {
        livery = withVertexAo(liveryPaint(carId, tier, look));
        owned.push(livery);
      }
      return livery;
    }
    if (name.startsWith("sign_#") && look.roofSign) return signMaterial(look.roofSign);
    if (name === "trim") return trimMaterial(tier);
    if (name === "light_brake") return brake;
    if (name === "light_reverse") return reverse;
    if (name === "light_head") return headlight(look.lightTint);
    if (name === "glass") return glassMaterial(look.windowTint);
    if (name === "rim" && look.rimPaint) return rimPaintMaterial(look.rimPaint);
    if (name === "caliper" && look.caliper) return caliperMaterial(look.caliper);
    if (name === "chrome" && material instanceof MeshStandardMaterial) {
      return reflectSky(material, REFLECTION.chrome);
    }
    if (name === "interior") return CAB_INTERIOR;
    if (name === "plate" && use === "live" && typeof document !== "undefined") {
      return plateMaterial(look);
    }
    return undefined;
  };
  const rims: Mesh[] = [];
  const cabin = cabinLayout(model);
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = object.material as Material;
    const { name } = material;
    if (name === "plate" && use === "live") mapPlate(object.geometry as BufferGeometry);
    if (RIM_MATERIALS.has(name)) rims.push(object);
    object.material = swaps(material, object) ?? object.material;
    const shadowable = !SKIP_SHADOW_PART.test(name) && !SKIP_SHADOW_PART.test(object.name);
    object.castShadow = shadowable;
    object.receiveShadow = shadowable;
  });

  const seat = model.getObjectByName("driver_seat");
  const figure =
    driver && seat
      ? new PersonaFigure(driver.persona, { pose: "seated", detail: "cab" }, driver.kit)
      : undefined;
  if (figure) seat?.add(figure.root);
  const riderSeats = cabin ? furnishCabin(model, cabin) : [];
  shadeWithAo(model);
  const door = model.getObjectByName("door_l");
  const steering = model.getObjectByName("steering_wheel");
  const wheels = WHEELS.map(([spin, steer]) => ({
    spin: model.getObjectByName(spin),
    steer: steer && model.getObjectByName(steer),
  }));
  root.updateMatrixWorld(true);
  const radius = wheelRadius(wheels[0]?.spin);
  const axles = axlesFrom(
    wheels.flatMap(({ spin }) => (spin ? [spin.getWorldPosition(new Vector3())] : [])),
  );
  const slammed = look.parts.tyres === SLAMMED_TYRES;
  if (slammed) {
    for (const { spin } of wheels) {
      if (!spin) continue;
      spin.rotation.x =
        spin.getWorldPosition(new Vector3()).z >= 0 ? -SLAMMED_CAMBER : SLAMMED_CAMBER;
    }
  }
  const stanceDrop = slammed ? SLAMMED_DROP : 0;
  const chassis = onChassis(model);
  chassis.position.y = BODY_PIVOT + stanceDrop;
  let underglowMat: MeshBasicMaterial | undefined;
  let underglowBase: Color | undefined;
  const spectrumUnderglow = look.underglow === "spectrum";
  if (use === "live" && look.underglow && typeof document !== "undefined") {
    const glowGeometry = new PlaneGeometry(halfLength * 2.15, halfWidth * 2.25);
    glowGeometry.rotateX(-Math.PI / 2);
    underglowBase = new Color(spectrumUnderglow ? UNDERGLOW_DEFAULT : look.underglow);
    underglowMat = new MeshBasicMaterial({
      map: underglowTexture(),
      color: underglowBase.clone().multiplyScalar(cabMoodGlow),
      transparent: true,
      opacity: 0.85,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const glowMesh = new Mesh(glowGeometry, underglowMat);
    glowMesh.name = "underglow";
    glowMesh.position.y = 0.025;
    model.add(glowMesh);
    owned.push(glowGeometry, underglowMat);
  }
  root.updateMatrixWorld(true);
  const seatMatrices = riderSeats.map((riderSeat) => riderSeat.matrixWorld.clone());
  const driverSeat = seat?.matrixWorld.clone();
  const riders: (Passenger | undefined)[] = [];
  const riderFigures: (InstancedMesh | undefined)[] = [];
  const suspension = new BodyDynamics();
  const tilt = new TiltFollower();
  const discs = typeof document === "undefined" ? [] : buildDiscs();
  let doorTime = DOOR_SECONDS;
  let glowTime = 0;
  let steerShown = 0;

  function buildDiscs() {
    const geometry = new CircleGeometry(radius * 0.98, 20);
    owned.push(geometry);
    return wheels.flatMap(({ spin }) => {
      if (!spin) return [];
      const material = new MeshBasicMaterial({
        map: blurTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: DoubleSide,
      });
      owned.push(material);
      const faces = discSides(spin.getWorldPosition(new Vector3()).z).map((side) => {
        const disc = new Mesh(geometry, material);
        disc.position.z = side * DISC_OFFSET;
        disc.visible = false;
        spin.add(disc);
        return disc;
      });
      const parts = rims.filter((rim) => rim.parent === spin || rim.parent?.parent === spin);
      return [{ faces, material, parts }];
    });
  }

  return {
    root,
    body: chassis.children[0]!,
    height,
    halfWidth,
    halfLength,
    get lateral() {
      return suspension.lateralAccel;
    },
    axles,
    passengerSeats: seatMatrices,
    driverSeat,
    driver: figure,
    seat(passengers) {
      riderSeats.forEach((riderSeat, index) => {
        const passenger = passengers[index];
        const before = riders[index];
        if (passenger?.customerId === before?.customerId && passenger?.tint === before?.tint) {
          return;
        }
        riders[index] = passenger;
        riderFigures[index]?.removeFromParent();
        riderFigures[index]?.dispose();
        const figure = passenger && passengerFigure(passenger);
        riderFigures[index] = figure;
        if (figure) riderSeat.add(figure);
      });
    },
    update(dt, frame) {
      steerShown += (frame.steer - steerShown) * (1 - Math.exp(-STEER_RATE * dt));
      const spin = frame.forward / radius;
      for (const wheel of wheels) {
        if (wheel.spin) wheel.spin.rotation.z -= spin * dt;
        if (wheel.steer) wheel.steer.rotation.y = steerShown * MAX_WHEEL_ANGLE;
      }
      const blur = ramp(Math.abs(spin), BLUR_FROM, BLUR_FULL);
      for (const { faces, material, parts } of discs) {
        for (const disc of faces) disc.visible = blur > 0;
        material.opacity = blur;
        for (const part of parts) part.visible = blur < BLUR_SWAP;
      }
      if (steering) steering.rotation.x = -steerShown * STEERING_TURN;

      const ground = tilt.step(frame.ground, frame.airborne, dt);
      const pose = suspension.update(frame, dt);
      const wheelie = pose.wheelie * WHEELIE_SCALE[carId];
      model.position.x = axles.rear * (1 - Math.cos(wheelie));
      model.position.y = ground.lift - axles.rear * Math.sin(wheelie);
      model.rotation.set(ground.roll, 0, ground.pitch + wheelie);
      const stunt = stuntRotation(frame.stunt, frame.stuntProgress ?? 0);
      chassis.rotation.set(pose.roll + stunt.roll, stunt.yaw, pose.pitch + stunt.pitch);
      chassis.position.y = BODY_PIVOT + stanceDrop + pose.heave;
      const sx = 1 + pose.squash * 0.5 + pose.stretchX;
      const sy = 1 - pose.squash + pose.stretchY;
      const sz = 1 + pose.squash * 0.5 - pose.stretchX * 0.45 - pose.stretchY * 0.35;
      chassis.scale.set(sx, sy, sz);

      if (underglowMat) {
        if (spectrumUnderglow) {
          glowTime += dt;
          underglowMat.color
            .setHSL((glowTime * SPECTRUM_RATE) % 1, 0.95, 0.56)
            .multiplyScalar(cabMoodGlow);
        } else if (underglowBase) {
          underglowMat.color.copy(underglowBase).multiplyScalar(cabMoodGlow);
        }
      }

      const brakeBoost = Math.max(1, 0.7 + cabMoodGlow * 0.3);
      brake.emissiveIntensity = (frame.braking ? BRAKE_GLOW : BRAKE_IDLE) * brakeBoost;
      reverse.emissiveIntensity = frame.reversing ? REVERSE_GLOW : 0;

      doorTime += dt;
      figure?.update(dt);
      if (door) door.rotation.y = -doorSwing(doorTime);
    },
    punch(kind, strength) {
      suspension.punch(kind, strength);
    },
    celebrate() {
      figure?.celebrate();
    },
    swingDoor() {
      doorTime = 0;
    },
    dispose() {
      for (const riderFigure of riderFigures) riderFigure?.dispose();
      figure?.dispose();
      for (const resource of owned) resource.dispose();
    },
  };
}
